import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { followingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { checkDistributedRateLimit } from "@/shared/utils/rate-limit";

const id = z.string().min(1).max(256);
const change = z.strictObject({ ids: z.array(id).min(1).max(100), kind: z.enum(["save", "like"]), add: z.boolean() });
function reply(status: number, body: object = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
async function marks(req: NextRequest) {
  if (!followingEnabled()) return reply(404);
  const write = req.method === "PUT";
  if (write && (!req.headers.has("origin") || !isSameOriginRequest(req))) return reply(403);
  try {
    const member = await getVerifiedMember();
    if (!member) return reply(401);
    if (!write) {
      const input = id.safeParse(req.nextUrl.searchParams.get("id"));
      if (!input.success) return reply(400);
      const { data, error } = await member.supabase.rpc("my_artwork_marks", { p_id: input.data }).maybeSingle();
      return error ? reply(503) : data ? reply(200, data) : reply(404);
    }
    const input = await readBoundedJson(req, 32000);
    if (!input.ok) return reply(input.status);
    const parsed = change.safeParse(input.value);
    if (!parsed.success) return reply(400);
    const { ids, kind, add } = parsed.data;
    if (ids.length > 1 && (kind !== "save" || !add)) return reply(400);
    const limit = await checkDistributedRateLimit("marks:" + member.user.id, 90, 600000);
    if (!limit.success) return reply(limit.unavailable ? 503 : 429);
    const { data, error } = await getSupabaseAdmin().rpc("set_member_marks", {
      p_member: member.user.id, p_ids: ids, p_kind: kind, p_add: add,
    });
    return error ? reply(503) : reply(200, { changed: data });
  } catch { return reply(503); }
}
export { marks as GET, marks as PUT };
