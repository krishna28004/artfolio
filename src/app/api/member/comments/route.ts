import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { discussionsEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { createClient } from "@/utils/supabase/server";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { checkDistributedRateLimit } from "@/shared/utils/rate-limit";
import { blockedMessage } from "@/features/members/schema/message";

const id = z.string().uuid();
const artwork = z.string().min(1).max(256);
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("submit"), id, artwork, body: z.string().trim().min(2).max(800) }),
  z.strictObject({ action: z.enum(["remove","report"]), id, artwork }),
  z.strictObject({ action: z.enum(["approved","rejected"]), id, previous: z.enum(["pending","reported"]) }),
]);
function reply(status: number, data: object = {}) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(req: NextRequest) {
  if (!discussionsEnabled()) return reply(404);
  try {
    const params = req.nextUrl.searchParams;
    if (params.has("queue")) {
      if (!await getAdmissionAdmin(req)) return reply(403);
      const { data, error } = await getSupabaseAdmin().from("artwork_comments")
        .select("id,artwork_id,body,status,created_at").in("status", ["pending","reported"])
        .order("created_at").limit(50);
      return error ? reply(503) : reply(200, { rows: data });
    }
    const work = artwork.safeParse(params.get("artwork"));
    const page = z.coerce.number().int().min(0).max(10000).safeParse(params.get("page") || "0");
    if (!work.success || !page.success) return reply(400);
    const client = await createClient();
    const { data, error } = await client.rpc("read_artwork_comments", { p_artwork: work.data })
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range(page.data*10,page.data*10+10);
    if (error) return reply(503);
    const { data: { user } } = await client.auth.getUser();
    return reply(200, { rows: data.slice(0,10), more: data.length > 10, signed: !!user?.email_confirmed_at });
  } catch { return reply(503); }
}

export async function POST(req: NextRequest) {
  if (!discussionsEnabled()) return reply(404);
  if (!req.headers.has("origin") || !isSameOriginRequest(req)) return reply(403);
  try {
    const input = await readBoundedJson(req, 5000);
    if (!input.ok) return reply(input.status);
    const parsed = schema.safeParse(input.value);
    if (!parsed.success) return reply(400);
    const v = parsed.data;
    const db = getSupabaseAdmin();
    if ("previous" in v) {
      const owner = await getAdmissionAdmin(req);
      if (!owner) return reply(403);
      const { data,error } = await db.from("artwork_comments").update({ status:v.action, reviewed_by:owner, reviewed_at:new Date().toISOString() })
        .eq("id",v.id).eq("status",v.previous).select("id").maybeSingle();
      return reply(error ? 503 : data ? 200 : 409);
    }
    const member = await getVerifiedMember();
    if (!member) return reply(401);
    const limit = await checkDistributedRateLimit("comments:" + member.user.id, 20, 600000);
    if (!limit.success) return reply(limit.unavailable ? 503 : 429);
    if (v.action === "remove") {
      const { error } = await db.from("artwork_comments").delete().eq("id",v.id).eq("author_id",member.user.id).eq("artwork_id",v.artwork);
      return reply(error ? 503 : 200);
    }
    const visible = await member.supabase.rpc("my_artwork_marks", { p_id:v.artwork }).maybeSingle();
    if (visible.error || !visible.data) return reply(visible.error ? 503 : 404);
    if (v.action === "submit") {
      if (blockedMessage(v.body)) return reply(422);
      const { error } = await db.from("artwork_comments").insert({id:v.id,artwork_id:v.artwork,author_id:member.user.id,body:v.body});
      return reply(error?.code === "23505" ? 409 : error ? 503 : 201);
    }
    const { data,error } = await db.from("artwork_comments").update({status:"reported"}).eq("id",v.id)
      .eq("artwork_id",v.artwork).neq("author_id",member.user.id).eq("status","approved").select("id").maybeSingle();
    return reply(error ? 503 : data ? 200 : 409);
  } catch { return reply(503); }
}
