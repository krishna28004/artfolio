import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { challengeMatches, commissionChallengeDigest, createCommissionVerification, readCommissionVerification } from "../src/features/commission/server/email-verification.ts";
import { consumeCommissionChallenge } from "../src/features/commission/server/email-challenge-store.ts";
import { POST as sendEmail } from "../src/app/api/commission/email/send/route.ts";
import { POST as verifyEmail } from "../src/app/api/commission/email/verify/route.ts";
import { POST as endVerification } from "../src/app/api/commission/email/end/route.ts";

test("commission email proof expires after one hour and rejects tampering", () => {
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-service-role-key";
  try {
    const now = 1_700_000_000_000;
    const marker = createCommissionVerification("patron@example.com", now);
    assert.ok(marker);
    assert.equal(readCommissionVerification(marker, now + 59 * 60_000), "patron@example.com");
    assert.equal(readCommissionVerification(marker, now + 60 * 60_000), null);
    assert.equal(readCommissionVerification(marker!.replace(/.$/, "x"), now), null);
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
});

test("email challenge hash is bound to challenge, address and code", () => {
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-service-role-key";
  try {
    const digest = commissionChallengeDigest("challenge-a", "patron@example.com", "123456");
    assert.equal(challengeMatches(digest, commissionChallengeDigest("challenge-a", "patron@example.com", "123456")), true);
    assert.equal(challengeMatches(digest, commissionChallengeDigest("challenge-b", "patron@example.com", "123456")), false);
    assert.equal(challengeMatches(digest, commissionChallengeDigest("challenge-a", "other@example.com", "123456")), false);
    assert.equal(challengeMatches(digest, commissionChallengeDigest("challenge-a", "patron@example.com", "654321")), false);
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
});

test("email code is consumed once, including after an incorrect attempt", async () => {
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-service-role-key";
  try {
    const records = new Map<string, string>();
    const store = { getdel: async <T>(key: string): Promise<T | null> => {
      const value = records.get(key) || null;
      records.delete(key);
      return value as T | null;
    } };
    const challenge = "5d9ad46e-2e9c-499c-bdfa-7f8665866840";
    records.set(`artfolio:commission:email-code:${challenge}`, commissionChallengeDigest(challenge, "patron@example.com", "123456")!);
    assert.equal(await consumeCommissionChallenge(store, challenge, "patron@example.com", "123456"), true);
    assert.equal(await consumeCommissionChallenge(store, challenge, "patron@example.com", "123456"), false);
    records.set(`artfolio:commission:email-code:${challenge}`, commissionChallengeDigest(challenge, "patron@example.com", "123456")!);
    assert.equal(await consumeCommissionChallenge(store, challenge, "patron@example.com", "999999"), false);
    assert.equal(await consumeCommissionChallenge(store, challenge, "patron@example.com", "123456"), false);
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
});

test("commission email endpoints reject cross-origin and malformed requests before providers", async () => {
  const foreign = await sendEmail(new NextRequest("https://artfolio.test/api/commission/email/send", {
    method: "POST", headers: { origin: "https://foreign.test", "content-type": "application/json" },
    body: JSON.stringify({ email: "patron@example.com" }),
  }));
  assert.equal(foreign.status, 403);

  const malformed = await verifyEmail(new NextRequest("https://artfolio.test/api/commission/email/verify", {
    method: "POST", headers: { origin: "https://artfolio.test", "content-type": "application/json" },
    body: JSON.stringify({ email: "patron@example.com", code: "not-a-code", challengeId: "wrong" }),
  }));
  assert.equal(malformed.status, 400);
});

test("ending commission verification clears the scoped access cookie", async () => {
  const response = await endVerification(new NextRequest("https://artfolio.test/api/commission/email/end", {
    method: "POST", headers: { origin: "https://artfolio.test" },
  }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie") || "", /artfolio-commission-verified=;/);
});

import { commissionEmailLimit } from "../src/features/commission/server/email-limit.ts";

test("network rejection does not spend an address attempt and rounds retry up", async () => {
  const calls: string[] = [];
  const result = await commissionEmailLimit(new Request("https://artfolio.test"), "customer@example.com", "send", async key => {
    calls.push(key);
    return { success: false, remaining: 0, resetMs: 1201 };
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /send_ip:/);
  assert.equal(result?.status, 429);
  assert.equal(result.headers.get("retry-after"), "2");
});

test("limiter outages fail closed without blaming the customer", async () => {
  for (const action of ["send", "verify"] as const) {
    const result = await commissionEmailLimit(new Request("https://artfolio.test"), "customer@example.com", action,
      async () => ({ success: false, unavailable: true, remaining: 0, resetMs: 60000 }));
    assert.equal(result?.status, 503);
    assert.equal(result.headers.get("retry-after"), "60");
  }
});

test("allowed networks still enforce the original address limit without exposing email", async () => {
  const calls: number[][] = [];
  const result = await commissionEmailLimit(new Request("https://artfolio.test"), "customer@example.com", "send",
    async (key, limit = 0, window = 0) => {
      assert.ok(!key.includes("@"));
      calls.push([limit, window]);
      return { success: calls.length === 1, remaining: 0, resetMs: 90000 };
    });
  assert.deepEqual(calls, [[8,3600000],[3,900000]]);
  assert.equal(result?.status, 429);
  assert.equal(result.headers.get("retry-after"), "90");
});

test("production readiness reports a missing store without sending email", async () => {
  const { HEAD } = await import("../src/app/api/commission/email/send/route.ts");
  const url = process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  try {
    const result = await HEAD();
    assert.equal(result.status, 503);
    assert.equal(await result.text(), "");
    assert.match(result.headers.get("cache-control") || "", /no-store/);
  } finally {
    if (url !== undefined) process.env.UPSTASH_REDIS_REST_URL = url;
  }
});
