import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { getCommissionEmailRedis } from "@/features/commission/server/email-challenge-store";
import { COMMISSION_CHALLENGE_SECONDS, commissionChallengeDigest, commissionChallengeKey, normalizedCommissionEmail } from "@/features/commission/server/email-verification";
import { commissionEmailLimit } from "@/features/commission/server/email-limit";

const noStore = { "Cache-Control": "private, no-store" };

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ success: false, message: "Invalid request origin." }, { status: 403, headers: noStore });
  }
  const body = await request.json().catch(() => null);
  const email = normalizedCommissionEmail(body?.email);
  if (!email) return NextResponse.json({ success: false, message: "Enter a valid email address." }, { status: 400, headers: noStore });
  const redis = getCommissionEmailRedis();
  const from = process.env.RESEND_FROM_EMAIL;
  const key = process.env.RESEND_API_KEY;
  if (!redis || !from || !key || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ success: false, message: "Email verification is not configured yet." }, { status: 503, headers: noStore });
  }
  try {
    const blocked = await commissionEmailLimit(request, email, "send");
    if (blocked) return blocked;
    const challengeId = crypto.randomUUID();
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
    const digest = commissionChallengeDigest(challengeId, email, code);
    if (!digest) throw new Error("Email code signing unavailable");
    await redis.set(commissionChallengeKey(challengeId), digest, { ex: COMMISSION_CHALLENGE_SECONDS });
    try {
      const sent = await new Resend(key).emails.send({
        from, to: email, subject: "Your Artfolio commission code",
        text: `Enter this one-time code on the Artfolio commission page: ${code}\n\nThe code expires in 10 minutes and can be used once. If you did not request it, you can ignore this email.`,
      }, { idempotencyKey: `commission-email-${challengeId}` });
      if (sent.error || !sent.data) throw new Error("Email provider rejected the request");
    } catch {
      await redis.del(commissionChallengeKey(challengeId)).catch(() => undefined);
      throw new Error("Email provider rejected the request");
    }
    return NextResponse.json({ success: true, challengeId }, { headers: noStore });
  } catch {
    return NextResponse.json({ success: false, message: "We could not send a code right now. Please try again later." }, { status: 503, headers: noStore });
  }
}

// Readiness probe for deployment checks. Never send mail, issue challenges or
// consume quotas. Coalesce concurrent requests and cache per warm instance.
let probe: { expires: number; result: Promise<boolean> } | undefined;
async function checkStore() {
  try {
    const store = getCommissionEmailRedis();
    if (!store) throw new Error("configuration");
    return await store.ping() === "PONG";
  } catch (error) {
    const detail = error instanceof Error ? error.message + " " + String((error.cause as {code?:string})?.code) : "";
    const category = /ENOTFOUND|EAI_AGAIN/i.test(detail) ? "DNS"
      : /unauthorized|wrongpass|invalid token|forbidden|401|403/i.test(detail) ? "AUTH"
      : /disabled|archived|suspended|paused/i.test(detail) ? "INACTIVE"
      : /quota|limit|exceeded/i.test(detail) ? "QUOTA"
      : /configuration/.test(detail) ? "CONFIG" : "CONNECTION";
    console.error("[COMMISSION_STORE]", { category });
    return false;
  }
}

export async function HEAD() {
  if (!probe || probe.expires <= Date.now()) {
    probe = { expires: Date.now() + 60000, result: checkStore() };
  }
  return new NextResponse(null, { status: await probe.result ? 204 : 503, headers: noStore });
}
