import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { followingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { checkDistributedRateLimit } from "@/shared/utils/rate-limit";

const change = z.strictObject({ artist: z.string().uuid(), follow: z.boolean() });
export async function PUT(request: NextRequest) {
  const reply = (status: number) => NextResponse.json({ success: status === 200 },
    { status, headers: { "Cache-Control": "private, no-store" } });
  if (!followingEnabled()) return reply(404);
  if (!request.headers.has("origin") || !isSameOriginRequest(request)) return reply(403);
  try {
    const member = await getVerifiedMember();
    if (!member) return reply(401);
    const body = await readBoundedJson(request, 512);
    if (!body.ok) return reply(body.status);
    const input = change.safeParse(body.value);
    if (!input.success || member.user.id === input.data.artist) return reply(400);
    const limit = await checkDistributedRateLimit("follow:" + member.user.id, 60, 600000);
    if (!limit.success) return reply(limit.unavailable ? 503 : 429);
    const { data, error } = await getSupabaseAdmin().rpc("set_artist_follow", {
      p_member: member.user.id, p_artist: input.data.artist, p_follow: input.data.follow,
    });
    return reply(error ? 503 : data ? 200 : 404);
  } catch { return reply(503); }
}
