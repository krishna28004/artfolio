import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { membersEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { readBoundedJson } from "@/features/members/server/request-json";
import { checkDistributedRateLimit } from "@/shared/utils/rate-limit";
import { blockedMessage } from "@/features/members/schema/message";

const uuid = z.string().uuid();
const message = z.object({ id: uuid, body: z.string().trim().min(1).max(1500) }).strict();
function reply(payload: object, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
}
const unavailable = () => reply({ error: "Conversation unavailable. Please retry." }, 503);

async function handle(req: NextRequest) {
  if (!membersEnabled()) return unavailable();
  const write = req.method !== "GET";
  if (write && !isSameOriginRequest(req)) return reply({ error: "Invalid origin." }, 403);
  try {
    const params = req.nextUrl.searchParams;
    const studio = params.has("studio");
    const actor = studio ? await getAdmissionAdmin(req) : (await getVerifiedMember())?.user.id;
    if (!actor) return reply({ error: "Sign in to view this conversation." }, 403);
    const db = getSupabaseAdmin();
    if (studio && !write && params.has("inbox")) {
      const { data, error } = await db.from("support_inbox").select("member_id,created_at,sender,unread,display_name")
        .order("created_at", { ascending: false }).limit(100);
      return error ? unavailable() : reply({ inbox: data });
    }
    const member = studio ? params.get("member") : actor;
    const application = params.get("application");
    if (!member || !uuid.safeParse(member).success || (application !== null && !uuid.safeParse(application).success))
      return reply({ error: "Invalid conversation." }, 400);
    if (application) {
      const { data, error } = await db.from("artist_applications").select("status")
        .eq("id", application).eq("user_id", member).maybeSingle();
      if (error) return unavailable();
      if (!data || (req.method === "POST" && data.status !== "submitted")) return reply({ error: "Review unavailable or closed." }, 403);
    }
    const thread = () => {
      const query = db.from("studio_messages").select("id,sender,body,created_at,seen_at").eq("member_id", member);
      return application ? query.eq("application_id", application) : query.is("application_id", null);
    };
    const incoming = studio ? "member" : "studio";
    if (!write) {
      const totals = db.from("studio_messages").select("id", { count: "exact", head: true })
        .eq("member_id", member).eq("sender", incoming).is("seen_at", null);
      const count = await (application ? totals.eq("application_id", application) : totals.is("application_id", null));
      if (count.error) return unavailable();
      const unread = count.count ?? 0;
      if (params.has("summary")) return reply({ unread });
      const before = params.get("before");
      const query = thread().order("created_at", { ascending: false }).order("id", { ascending: false });
      if (before !== null) {
        if (!uuid.safeParse(before).success) return reply({ error: "Invalid cursor." }, 400);
        const { data: cursor } = await thread().eq("id", before).maybeSingle();
        if (!cursor) return reply({ error: "History unavailable." }, 404);
        query.or("created_at.lt." + cursor.created_at + ",and(created_at.eq." + cursor.created_at + ",id.lt." + cursor.id + ")");
      }
      const { data, error } = await query.limit(31);
      return error ? unavailable() : reply({ unread, more: data.length > 30, messages: data.slice(0, 30).reverse() });
    }
    const input = await readBoundedJson(req, 8000);
    if (!input.ok) return reply({ error: "Invalid request." }, input.status);
    if (req.method === "PATCH") {
      const ids = z.array(uuid).min(1).max(30).safeParse(input.value);
      if (!ids.success) return reply({ error: "Invalid messages." }, 400);
      const update = db.from("studio_messages").update({ seen_at: new Date().toISOString() })
        .eq("member_id", member).eq("sender", incoming).is("seen_at", null).in("id", ids.data);
      const { error } = await (application ? update.eq("application_id", application) : update.is("application_id", null));
      return error ? unavailable() : reply({ saved: true });
    }
    const parsed = message.safeParse(input.value);
    if (!parsed.success) return reply({ error: "Enter up to 1,500 characters." }, 400);
    const { id, body } = parsed.data;
    const limit = await checkDistributedRateLimit("studio-message:" + actor, studio ? 120 : 20, 600000);
    if (!limit.success) return limit.unavailable ? unavailable() : reply({ error: "Please wait before replying." }, 429);
    if (blockedMessage(body)) return reply({ error: "Please remove abusive language or threats before sending." }, 422);
    const sender = studio ? "studio" : "member";
    const { error } = await db.from("studio_messages").insert({ id, body, member_id: member, application_id: application, sender });
    if (error?.code === "23505") {
      const { data } = await thread().eq("id", id).maybeSingle();
      if (data?.body === body && data.sender === sender) return reply({ sent: true });
      return reply({ error: "Message changed. Please refresh." }, 409);
    }
    return error ? unavailable() : reply({ sent: true }, 201);
  } catch { return unavailable(); }
}
export { handle as GET, handle as POST, handle as PATCH };
