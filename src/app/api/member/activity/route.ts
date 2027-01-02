import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { followingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { checkDistributedRateLimit } from "@/shared/utils/rate-limit";

const key = z.string().min(3).max(300);
const cursor = z.strictObject({ before: z.iso.datetime({ offset: true }), key });
function reply(status: number, data: object = {}) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(req: NextRequest) {
  if (!followingEnabled()) return reply(404);
  try {
    const member = await getVerifiedMember();
    if (!member) return reply(401);
    const params = req.nextUrl.searchParams;
    const parsed = cursor.safeParse({ before: params.get("before"), key: params.get("key") });
    if ((params.has("before") || params.has("key")) && !parsed.success) return reply(400);
    const { data, error } = await member.supabase.rpc("my_member_activity", parsed.success ?
      { p_before: parsed.data.before, p_key: parsed.data.key } : {});
    return error ? reply(503) : reply(200, { items: data.slice(0, 20), more: data.length > 20 });
  } catch { return reply(503); }
}
export async function PUT(req: NextRequest) {
  if (!followingEnabled()) return reply(404);
  if (!req.headers.has("origin") || !isSameOriginRequest(req)) return reply(403);
  try {
    const member = await getVerifiedMember();
    if (!member) return reply(401);
    const input = await readBoundedJson(req, 1024);
    if (!input.ok) return reply(input.status);
    const parsed = key.safeParse(input.value);
    if (!parsed.success) return reply(400);
    const limit = await checkDistributedRateLimit("activity:" + member.user.id, 90, 600000);
    if (!limit.success) return reply(limit.unavailable ? 503 : 429);
    const { data, error } = await member.supabase.rpc("read_member_activity", { p_key: parsed.data });
    return reply(error ? 503 : data ? 200 : 404);
  } catch { return reply(503); }
}
