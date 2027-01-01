import { NextRequest, NextResponse } from "next/server";
import { artistApplicationSchema } from "@/features/members/schema/application";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { artistApplicationsEnabled, membersEnabled } from "@/features/members/server/gates";
import { checkDistributedRateLimit, getClientIp } from "@/shared/utils/rate-limit";
import { readBoundedJson } from "@/features/members/server/request-json";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const privateHeaders = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status, headers: privateHeaders });

export async function GET() {
  if (!membersEnabled()) return fail(503, "Member access is not open yet.");
  try {
    const member = await getVerifiedMember();
    if (!member) return fail(401, "Sign in with a confirmed account.");
    const [{ data: applications, error: applicationsError }, { data: access, error: accessError }] = await Promise.all([
      member.supabase.from("artist_applications")
        .select("id,display_name,portfolio_url,statement,status,submitted_at,reviewed_at,decision_reason")
        .eq("user_id", member.user.id).order("submitted_at", { ascending: false }).limit(10),
      member.supabase.from("artist_access").select("status,granted_at,updated_at,status_reason")
        .eq("user_id", member.user.id).maybeSingle(),
    ]);
    if (applicationsError || accessError) return fail(503, "Application status is unavailable.");
    return NextResponse.json({ success: true, applications: applications || [], access: access || null }, { headers: privateHeaders });
  } catch { return fail(503, "Application status is unavailable."); }
}

export async function POST(request: NextRequest) {
  if (!artistApplicationsEnabled()) return fail(503, "Artist applications are not open yet.");
  if (!isSameOriginRequest(request)) return fail(403, "Invalid request origin.");
  try {
    const member = await getVerifiedMember();
    if (!member) return fail(401, "Sign in with a confirmed account.");
    const limit = await checkDistributedRateLimit(`artist-application:${member.user.id}:${getClientIp(request)}`, 3, 60 * 60 * 1000);
    if (!limit.success) return fail(429, "Please wait before trying again.");
    const body = await readBoundedJson(request, 10_000);
    if (!body.ok) return fail(body.status, "Provide a valid JSON application.");
    const parsed = artistApplicationSchema.safeParse(body.value);
    if (!parsed.success) return fail(400, "Check your name, HTTPS portfolio link and statement.");
    const { data: existingAccess, error: accessError } = await member.supabase.from("artist_access")
      .select("status").eq("user_id", member.user.id).maybeSingle();
    if (accessError) return fail(503, "Artist status is unavailable.");
    if (existingAccess) return fail(409, "This account already has artist access. Contact the platform for a status review.");
    // Only this verified, rate-limited route can create applications. The
    // authenticated DB role has no INSERT privilege, even while flags are off.
    const admin = getSupabaseAdmin();
    const { error: profileError } = await admin.from("member_profiles")
      .insert({ user_id: member.user.id, display_name: parsed.data.displayName });
    if (profileError && profileError.code !== "23505") return fail(503, "Member profile could not be prepared.");
    const { data, error } = await admin.from("artist_applications")
      .insert({ user_id: member.user.id, display_name: parsed.data.displayName,
        portfolio_url: parsed.data.portfolioUrl, statement: parsed.data.statement })
      .select("id,status,submitted_at").single();
    if (error?.code === "23505") return fail(409, "An application is already pending.");
    if (error || !data) return fail(503, "Application could not be submitted.");
    return NextResponse.json({ success: true, application: data }, { status: 201, headers: privateHeaders });
  } catch { return fail(503, "Application could not be submitted."); }
}
