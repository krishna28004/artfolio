import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { artistAccessStateSchema } from "@/features/members/schema/application";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { membersEnabled } from "@/features/members/server/gates";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => NextResponse.json({ success: false }, { status, headers });

export async function POST(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  if (!membersEnabled()) return fail(503);
  if (!isSameOriginRequest(request)) return fail(403);
  try {
    const actor = await getAdmissionAdmin(request);
    if (!actor) return fail(403);
    const { userId } = await context.params;
    if (!z.string().uuid().safeParse(userId).success) return fail(400);
    const body = await readBoundedJson(request, 1500);
    if (!body.ok) return fail(body.status);
    const input = artistAccessStateSchema.safeParse(body.value);
    if (!input.success) return fail(400);
    const { data, error } = await getSupabaseAdmin().rpc("set_artist_access_state", {
      p_user_id: userId, p_state: input.data.state,
      p_reason: input.data.reason, p_actor: actor,
    });
    if (error?.code === "23505") return fail(409);
    if (error || data !== input.data.state) return fail(503);
    return NextResponse.json({ success: true, status: data }, { headers });
  } catch { return fail(503); }
}
