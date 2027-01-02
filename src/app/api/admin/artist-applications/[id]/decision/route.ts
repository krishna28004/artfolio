import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { artistDecisionSchema } from "@/features/members/schema/application";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { membersEnabled } from "@/features/members/server/gates";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => NextResponse.json({ success: false }, { status, headers });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!membersEnabled()) return fail(503);
  if (!isSameOriginRequest(request)) return fail(403);
  try {
    const actor = await getAdmissionAdmin(request);
    if (!actor) return fail(403);
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) return fail(400);
    const body = await readBoundedJson(request, 1500);
    if (!body.ok) return fail(body.status);
    const input = artistDecisionSchema.safeParse(body.value);
    if (!input.success) return fail(400);
    const { data, error } = await getSupabaseAdmin().rpc("review_artist_application", {
      p_application_id: id, p_decision: input.data.decision,
      p_reason: input.data.reason, p_actor: actor,
    });
    if (error?.code === "23505") return fail(409);
    if (error || data !== id) return fail(503);
    return NextResponse.json({ success: true, applicationId: id, decision: input.data.decision }, { headers });
  } catch { return fail(503); }
}
