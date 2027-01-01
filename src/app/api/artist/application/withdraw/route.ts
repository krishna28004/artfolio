import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { z } from "zod";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { membersEnabled } from "@/features/members/server/gates";
import { checkDistributedRateLimit, getClientIp } from "@/shared/utils/rate-limit";
import { readBoundedJson } from "@/features/members/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => NextResponse.json({ success: false }, { status, headers });

export async function POST(request: NextRequest) {
  if (!membersEnabled()) return fail(503);
  if (!isSameOriginRequest(request)) return fail(403);
  try {
    const member = await getVerifiedMember();
    if (!member) return fail(401);
    const limit = await checkDistributedRateLimit(`artist-withdraw:${member.user.id}:${getClientIp(request)}`, 10, 60 * 60 * 1000);
    if (!limit.success) return fail(429);
    const body = await readBoundedJson(request, 1000);
    if (!body.ok) return fail(body.status);
    const parsed = z.object({ applicationId: z.string().uuid() }).safeParse(body.value);
    if (!parsed.success) return fail(400);
    const { data, error } = await member.supabase.rpc("withdraw_artist_application", { p_application_id: parsed.data.applicationId });
    if (error) return fail(503);
    if (data !== true) return fail(404);
    return NextResponse.json({ success: true }, { headers });
  } catch { return fail(503); }
}
