import "server-only";
import { NextResponse } from "next/server";
import { checkDistributedRateLimit, getClientIp } from "@/shared/utils/rate-limit";
import { commissionEmailDigest } from "@/features/commission/server/email-verification";

export async function commissionEmailLimit(request: Request, email: string, action: "send" | "verify",
  check = checkDistributedRateLimit) {
  const ip = getClientIp(request);
  const send = action === "send";
  const prefix = "commission_email_" + action;
  const network = await check(prefix + "_ip:" + ip, send ? 8 : 15, send ? 3600000 : 900000);
  // An already blocked client must not exhaust another customer's address budget.
  const result = network.success
    ? await check(prefix + "_address:" + commissionEmailDigest(email), send ? 3 : 8, 900000)
    : network;
  if (result.success) return null;
  const unavailable = result.unavailable || (!network.success && ip === "untrusted-client");
  const retry = Math.max(1, Math.ceil(result.resetMs / 1000));
  const scope = unavailable ? "service" : network.success ? "address" : "network";
  console.warn("[COMMISSION_EMAIL_LIMIT]", { action, scope, retry });
  const message = unavailable ? "Email verification is temporarily unavailable."
    : send ? "Please wait before requesting another code." : "Please wait before trying another code.";
  return NextResponse.json({ success: false, message }, {
    status: unavailable ? 503 : 429,
    headers: { "Cache-Control": "private, no-store", "Retry-After": String(retry) },
  });
}
