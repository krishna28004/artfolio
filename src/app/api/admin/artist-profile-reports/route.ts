import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { artistModerationEnabled } from "@/features/members/server/gates";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status, headers });

export async function GET(request: NextRequest) {
  if (!artistModerationEnabled()) return fail(503, "Profile moderation is not open yet.");
  try {
    if (!await getAdmissionAdmin(request)) return fail(403, "Owner MFA session and platform grant required.");
    const { data: held, error: holdError } = await getSupabaseAdmin().from("artist_profiles")
      .select("user_id,display_name,slug,bio,website_url,instagram_handle,updated_at")
      .eq("moderation_hidden", true).order("updated_at").order("user_id").limit(100);
    if (holdError) return fail(503, "Hidden profiles are unavailable.");
    const { data: reports, error } = await getSupabaseAdmin().from("artist_profile_reports")
      .select("id,artist_user_id,reporter_user_id,reason,details,created_at")
      .eq("status", "open").order("created_at").limit(100);
    if (error) return fail(503, "Report queue is unavailable.");
    const ids = [...new Set((reports || []).map(report => report.artist_user_id))];
    const { data: profiles, error: profilesError } = ids.length
      ? await getSupabaseAdmin().from("artist_profiles").select("user_id,slug,display_name,is_public").in("user_id", ids)
      : { data: [], error: null };
    if (profilesError) return fail(503, "Report queue is unavailable.");
    const profileMap = new Map((profiles || []).map(profile => [profile.user_id, profile]));
    return NextResponse.json({ success: true, held, reports: (reports || []).map(report => ({ ...report, profile: profileMap.get(report.artist_user_id) || null })) }, { headers });
  } catch { return fail(503, "Report queue is unavailable."); }
}

export async function POST(request: NextRequest) {
  if (!artistModerationEnabled()) return fail(503, "Profile moderation is not open yet.");
  if (!isSameOriginRequest(request)) return fail(403, "Invalid request origin.");
  try {
    const actor = await getAdmissionAdmin(request);
    if (!actor) return fail(403, "Owner MFA session and platform grant required.");
    const body = await readBoundedJson(request, 4_000);
    if (!body.ok) return fail(body.status, "Provide valid moderation details.");
    const release = z.strictObject({
      decision: z.literal("release"), artistId: z.uuid(), revision: z.iso.datetime({ offset: true }),
      reason: z.string().trim().min(3).max(1000),
    }).safeParse(body.value);
    if (release.success) {
      const { error } = await getSupabaseAdmin().rpc("release_artist_profile_hold", {
        p_artist: release.data.artistId, p_actor: actor, p_reason: release.data.reason, p_revision: release.data.revision,
      });
      if (error?.code === "P0002") return fail(409, "The profile changed. Refresh the queue and review it again.");
      if (error) return fail(error.code === "42501" ? 403 : 503, "The hold could not be lifted.");
      return NextResponse.json({ success: true }, { headers });
    }
    const parsed = z.strictObject({ reportId: z.string().uuid(), decision: z.enum(["dismissed", "profile_hidden"]), reason: z.string().trim().min(3).max(1000) }).safeParse(body.value);
    if (!parsed.success) return fail(400, "Check your moderation decision and reason.");
    const { data, error } = await getSupabaseAdmin().rpc("review_artist_profile_report", {
      p_report_id: parsed.data.reportId, p_decision: parsed.data.decision,
      p_reason: parsed.data.reason, p_actor: actor,
    });
    if (error) return fail(error.code === "23505" ? 409 : 503, "Report decision could not be saved.");
    return NextResponse.json({ success: true, reportId: data }, { headers });
  } catch { return fail(503, "Report decision could not be saved."); }
}
