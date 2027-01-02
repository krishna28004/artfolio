import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { artistModerationEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { readBoundedJson } from "@/features/members/server/request-json";
import { checkDistributedRateLimit, getClientIp } from "@/shared/utils/rate-limit";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const schema = z.strictObject({ slug: z.string().min(3).max(80), reason: z.enum(["impersonation", "copyright", "inappropriate", "spam", "other"]), details: z.string().max(1000).default("") });

export async function POST(request: NextRequest) {
  if (!artistModerationEnabled()) return NextResponse.json({ success: false, message: "Profile reporting is not open yet." }, { status: 503, headers });
  if (!isSameOriginRequest(request)) return NextResponse.json({ success: false, message: "Invalid request origin." }, { status: 403, headers });
  try {
    const member = await getVerifiedMember();
    if (!member) return NextResponse.json({ success: false, message: "Sign in with a confirmed account to report a profile." }, { status: 401, headers });
    const limit = await checkDistributedRateLimit(`artist-profile-report:${member.user.id}:${getClientIp(request)}`, 5, 24 * 60 * 60 * 1000);
    if (!limit.success) return NextResponse.json({ success: false, message: "Report limit reached. Try again later." }, { status: 429, headers });
    const body = await readBoundedJson(request, 4_000);
    if (!body.ok) return NextResponse.json({ success: false, message: "Provide valid report details." }, { status: body.status, headers });
    const parsed = schema.safeParse(body.value);
    if (!parsed.success) return NextResponse.json({ success: false, message: "Check your report details." }, { status: 400, headers });
    const admin = getSupabaseAdmin();
    const { data: profile, error: profileError } = await admin.from("artist_profiles")
      .select("user_id").eq("slug", parsed.data.slug).eq("is_public", true).maybeSingle();
    if (profileError) return NextResponse.json({ success: false, message: "Report service is unavailable." }, { status: 503, headers });
    if (!profile || profile.user_id === member.user.id) return NextResponse.json({ success: false, message: "This profile cannot be reported." }, { status: 404, headers });
    const { error } = await admin.from("artist_profile_reports").insert({
      reporter_user_id: member.user.id, artist_user_id: profile.user_id,
      reason: parsed.data.reason, details: parsed.data.details.trim(),
    });
    if (error?.code === "23505") return NextResponse.json({ success: true, message: "You already have an open report for this profile." }, { headers });
    if (error) return NextResponse.json({ success: false, message: "Report could not be submitted." }, { status: 503, headers });
    return NextResponse.json({ success: true, message: "Report sent to the Artfolio review team." }, { status: 201, headers });
  } catch { return NextResponse.json({ success: false, message: "Report could not be submitted." }, { status: 503, headers }); }
}
