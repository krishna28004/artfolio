import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artistApplicationSchema, artistDecisionSchema, artistAccessStateSchema } from "../src/features/members/schema/application.ts";
import { NextRequest } from "next/server";
import { POST as decide } from "../src/app/api/admin/artist-applications/[id]/decision/route.ts";
import { isSameOriginRequest } from "../src/shared/utils/request-origin.ts";
import { POST as setAccess } from "../src/app/api/admin/artist-access/[userId]/route.ts";

const migration = readFileSync(new URL("../supabase/migrations/20261031010000_member_artist_admission.sql", import.meta.url), "utf8");

test("application validation requires a usable portfolio and substantive statement", () => {
  const valid = { displayName: "Artist A", portfolioUrl: "https://example.com/works", statement: "I create original paintings and drawings that explore memory, materials, identity, and the places where people meet in everyday life." };
  assert.equal(artistApplicationSchema.safeParse(valid).success, true);
  for (const url of ["http://example.com", "https://user:pass@example.com", "javascript:alert(1)"]) {
    assert.equal(artistApplicationSchema.safeParse({ ...valid, portfolioUrl: url }).success, false);
  }
  assert.equal(artistApplicationSchema.safeParse({ ...valid, statement: "hi" }).success, false);
});

test("review and access inputs reject unreasoned or invalid changes", () => {
  assert.equal(artistDecisionSchema.safeParse({ decision: "approved", reason: "Portfolio reviewed" }).success, true);
  assert.equal(artistDecisionSchema.safeParse({ decision: "approved", reason: "" }).success, false);
  assert.equal(artistDecisionSchema.safeParse({ decision: "pending", reason: "Portfolio reviewed" }).success, false);
  assert.equal(artistAccessStateSchema.safeParse({ state: "suspended", reason: "Policy violation" }).success, true);
  assert.equal(artistAccessStateSchema.safeParse({ state: "owner", reason: "Policy violation" }).success, false);
});
test("member and review writes accept the browser Host and reject foreign origins", () => {
  const url = "http://localhost:3227/api/artist/application";
  const headers = { host: "127.0.0.1:3227", origin: "http://127.0.0.1:3227" };
  assert.equal(isSameOriginRequest(new NextRequest(url, { method: "POST", headers })), true);
  for (const origin of ["https://127.0.0.1:3227", "http://another.example", "null"]) {
    assert.equal(isSameOriginRequest(new NextRequest(url, { method: "POST", headers: { ...headers, origin } })), false);
  }
});

test("SQL keeps artist grants behind service role and blocks client self-grant", () => {
  for (const table of ["member_profiles", "artist_applications", "artist_access", "platform_admin_grants", "artist_access_events"]) {
    assert.match(migration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
  }
  assert.doesNotMatch(migration, /GRANT\s+INSERT\s*(?:\([^)]*\))?\s+ON\s+public\.(?:member_profiles|artist_applications|artist_access|platform_admin_grants)\s+TO\s+authenticated/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.review_artist_application\([^;]+\) TO service_role;/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.set_artist_access_state\([^;]+\) TO service_role;/);
  assert.match(migration, /auth\.role\(\) IS DISTINCT FROM 'service_role'/);
  assert.match(migration, /v_previous = 'revoked'/);
  assert.match(migration, /WHERE user_id = p_actor AND role = 'super_admin' AND active/);
});

test("live M2 verifier is pinned, fail-closed and limited to disposable synthetic rows", () => {
  const verifier = readFileSync(new URL("../scripts/verify-m2-test.mjs", import.meta.url), "utf8");
  const setup = readFileSync(new URL("../scripts/configure-m2-test.ps1", import.meta.url), "utf8");
  assert.match(verifier, /const projectRef = 'lusshzmyivdwnailwalv'/);
  assert.match(verifier, /sb_publishable_/);
  assert.match(verifier, /sb_secret_/);
  assert.match(setup, /StartsWith\('sb_publishable_'/);
  assert.match(setup, /StartsWith\('sb_secret_'/);
  assert.match(setup, /No key was received/);
  assert.match(setup, /This is a Secret key\. The first prompt needs the Publishable key/);
  assert.match(setup, /This is a Publishable key\. The second prompt needs the Secret key/);
  assert.match(setup, /privateHeaders\.Authorization = 'Bearer ' \+ \$service/);
  assert.match(verifier, /if \(!execute && !statusOnly\) \{/);
  assert.match(verifier, /Refusing a URL outside the pinned M2 test project/);
  assert.match(verifier, /role === 'anon'/);
  assert.match(verifier, /role === 'service_role'/);
  assert.match(verifier, /adminList\.users\.length === 0/);
  assert.match(verifier, /buckets\.length === 0/);
  assert.match(verifier, /counts\.every\(\(\[, count\]\) => count === 0\)/);
  assert.match(verifier, /example\.invalid/);
  assert.match(verifier, /finally \{\s*try \{ await removeSyntheticData\(\); \}/);
  assert.match(verifier, /\.delete\(\)\.in\('user_id', unique\)/);
  assert.doesNotMatch(verifier, /process\.env\.(?:SUPABASE_URL|DATABASE_URL)|lusshzmyivdwnailwalv[^\n]*(?:vtmzwbvpkllbwfpnnkub|Production)/i);
});

test("legacy machine owner key cannot approve or suspend artists", async () => {
  const old = {
    memberFlag: process.env.ARTFOLIO_MEMBERS_ENABLED,
    email: process.env.ADMIN_EMAIL,
    secret: process.env.ADMIN_API_SECRET,
  };
  process.env.ARTFOLIO_MEMBERS_ENABLED = "true";
  process.env.ADMIN_EMAIL = "owner@example.com";
  process.env.ADMIN_API_SECRET = "test-only-machine-secret";
  try {
    const id = "00000000-0000-4000-8000-000000000001";
    const headers = { "content-type": "application/json", "x-admin-key": "test-only-machine-secret" };
    const decision = await decide(new NextRequest(`http://localhost/api/admin/artist-applications/${id}/decision`, {
      method: "POST", headers, body: JSON.stringify({ decision: "approved", reason: "Reviewed portfolio" }),
    }), { params: Promise.resolve({ id }) });
    assert.equal(decision.status, 403);
    const transition = await setAccess(new NextRequest(`http://localhost/api/admin/artist-access/${id}`, {
      method: "POST", headers, body: JSON.stringify({ state: "suspended", reason: "Policy breach" }),
    }), { params: Promise.resolve({ userId: id }) });
    assert.equal(transition.status, 403);
  } finally {
    if (old.memberFlag === undefined) delete process.env.ARTFOLIO_MEMBERS_ENABLED;
    else process.env.ARTFOLIO_MEMBERS_ENABLED = old.memberFlag;
    if (old.email === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = old.email;
    if (old.secret === undefined) delete process.env.ADMIN_API_SECRET;
    else process.env.ADMIN_API_SECRET = old.secret;
  }
});
