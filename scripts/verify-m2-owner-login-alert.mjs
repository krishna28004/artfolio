import { randomBytes, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { resolve } from 'node:path';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

const expectedProjectRef = 'lusshzmyivdwnailwalv';
const reviewFlow = process.argv.includes('--review-flow');
if (!process.argv.includes('--execute')) {
  console.log(JSON.stringify({ projectRef: expectedProjectRef, executionRequired: '--execute', databaseWrites: false, emailsSent: false }));
  process.exit(0);
}
const envPath = resolve('.env.m2.local');
const parsed = Object.fromEntries(readFileSync(envPath, 'utf8').split(/\r?\n/)
  .filter((line) => line && !line.trimStart().startsWith('#'))
  .map((line) => {
    const splitAt = line.indexOf('=');
    return splitAt < 0 ? [line, ''] : [line.slice(0, splitAt), line.slice(splitAt + 1)];
  }));
const projectUrl = parsed.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = parsed.SUPABASE_SERVICE_ROLE_KEY;
const from = parsed.RESEND_FROM_EMAIL;
const recipient = parsed.ADMIN_NOTIFICATION_EMAIL;
const resendKey = parsed.RESEND_API_KEY;

if (!projectUrl || new URL(projectUrl).hostname.split('.')[0] !== expectedProjectRef) {
  throw new Error('Refusing to run: local configuration is not pinned to the M2 test project.');
}
if (!anonKey || !serviceKey || !resendKey || !from || !recipient) {
  throw new Error('M2 Supabase and Resend settings are incomplete.');
}

const admin = createClient(projectUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const status = await fetch(`${projectUrl}/rest/v1/member_profiles?select=user_id&limit=0`, {
  headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
});
if (!status.ok) throw new Error('M2 read-only preflight failed.');
const { data: listed, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
if (listError || listed.users.length !== 0) throw new Error('M2 Auth preflight is not empty; no fixture was created.');
for (const table of ['member_profiles', 'artist_applications', 'artist_access', 'platform_admin_grants', 'artist_access_events', 'owner_login_alerts']) {
  const check = await admin.from(table).select('*').limit(1);
  if (check.error || !Array.isArray(check.data) || check.data.length !== 0) {
    throw new Error(`M2 table preflight failed for ${table}; no fixture was created.`);
  }
}

const email = recipient.trim().toLowerCase();
const password = `${randomBytes(36).toString('base64url')}aA1!`;
let userId;
let sessionId;
let server;
let created = false;
let alertCreated = false;
let routeStatus = null;
let assurance = null;
let bootstrapStatus = null;
let bootstrapFailure = null;
let cookieClaimsAal = null;
let cookieAssuranceLevel = null;
let startupLog = '';
let failure = null;
let memberId = null;
let reviewPageStatus = null;
let queueStatus = null;
let decisionStatus = null;
let suspensionStatus = null;

function base32Decode(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of value.replace(/=+$/g, '').toUpperCase()) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error('Authenticator secret format was invalid.');
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function totp(secret) {
  const counter = Math.floor(Date.now() / 30000);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', base32Decode(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolvePromise, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolvePromise));
  const { port } = probe.address();
  await new Promise((resolvePromise) => probe.close(resolvePromise));
  return port;
}

async function waitForServer(url, child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child && child.exitCode !== null) {
      const category = /EADDRINUSE/i.test(startupLog) ? 'port in use'
        : /lock/i.test(startupLog) ? 'build lock'
        : /module not found|MODULE_NOT_FOUND/i.test(startupLog) ? 'missing module'
        : /unknown option/i.test(startupLog) ? 'CLI option'
        : /access denied|EPERM|EACCES/i.test(startupLog) ? 'filesystem access'
        : 'other';
      throw new Error(`Isolated M2 app server exited before becoming ready (${category}; code ${child.exitCode}).`);
    }
    try {
      const response = await fetch(`${url}/admin/login`, { signal: AbortSignal.timeout(1500) });
      if (response.status === 200) return;
    } catch {}
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 1000));
  }
  throw new Error('Isolated M2 app server did not become ready.');
}

try {
  const { data: userData, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { m2_temporary_owner_fixture: true },
  });
  if (createError || !userData.user) throw new Error('Could not create the temporary owner fixture in M2.');
  created = true;
  userId = userData.user.id;

  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const childEnv = {
    ...process.env,
    ...parsed,
    ADMIN_EMAIL: email,
    ARTFOLIO_MEMBERS_ENABLED: reviewFlow ? 'true' : 'false',
    ARTFOLIO_ARTIST_APPLICATIONS_ENABLED: reviewFlow ? 'true' : 'false',
    ARTFOLIO_M2_ISOLATED_DEV: 'true',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  server = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: process.cwd(), env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  for (const stream of [server.stdout, server.stderr]) {
    stream.on('data', (chunk) => { startupLog = (startupLog + chunk.toString()).slice(-6000); });
  }
  await waitForServer(baseUrl, server);

  const cookieJar = new Map();
  const auth = createServerClient(projectUrl, anonKey, {
    cookies: {
      getAll: () => [...cookieJar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (updates) => { for (const { name, value } of updates) cookieJar.set(name, value); },
    },
  });
  const { error: signInError } = await auth.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error('Temporary owner sign-in failed.');

  const { data: enrolled, error: enrollError } = await auth.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'M2 temporary owner test' });
  if (enrollError || !enrolled?.totp?.secret || !enrolled.id) throw new Error('Temporary owner MFA enrollment failed.');
  const { error: verifyError } = await auth.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) });
  if (verifyError) throw new Error('Temporary owner MFA verification failed.');
  const { data: level, error: levelError } = await auth.auth.mfa.getAuthenticatorAssuranceLevel();
  if (levelError || level?.currentLevel !== 'aal2') throw new Error('Temporary owner session did not reach MFA assurance level 2.');
  assurance = level.currentLevel;

  const { data: claims, error: claimsError } = await auth.auth.getClaims();
  sessionId = claims?.claims?.session_id;
  if (claimsError || claims?.claims?.aal !== 'aal2' || typeof sessionId !== 'string') {
    throw new Error('Verified MFA session claims were unavailable.');
  }
  const { data: active, error: activeError } = await admin.rpc('is_owner_session_active', {
    p_session_id: sessionId, p_user_id: userId,
  });
  if (activeError || active !== true) throw new Error('Temporary owner session was not active in the test database.');

  const cookieHeader = [...cookieJar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  const cookieClient = createServerClient(projectUrl, anonKey, {
    cookies: {
      getAll: () => [...cookieJar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (updates) => { for (const { name, value } of updates) cookieJar.set(name, value); },
    },
  });
  const [{ data: cookieClaims }, { data: cookieLevel }] = await Promise.all([
    cookieClient.auth.getClaims(), cookieClient.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  cookieClaimsAal = cookieClaims?.claims?.aal ?? null;
  cookieAssuranceLevel = cookieLevel?.currentLevel ?? null;
  const bootstrapResponse = await fetch(`${baseUrl}/api/admin/commissions?status=auth`, {
    headers: { cookie: cookieHeader },
  });
  bootstrapStatus = bootstrapResponse.status;
  if (!bootstrapResponse.ok) {
    const bootstrapBody = await bootstrapResponse.json().catch(() => ({}));
    bootstrapFailure = typeof bootstrapBody.message === 'string' ? bootstrapBody.message : 'no public diagnostic';
    throw new Error('Owner bootstrap check did not recognize the temporary session.');
  }
  if (reviewFlow) {
    const { error: alertSetupError } = await admin.from('owner_login_alerts').insert({ session_id: sessionId, user_id: userId });
    if (alertSetupError) throw new Error('Temporary owner alert fixture could not be created.');
  } else {
    const response = await fetch(`${baseUrl}/api/admin/session`, {
      method: 'POST', headers: { cookie: cookieHeader, origin: baseUrl, 'content-type': 'application/json' }, body: '{}',
    });
    routeStatus = response.status;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success !== true) throw new Error(`Owner session endpoint returned HTTP ${response.status}.`);
  }

  const { data: alert, error: alertError } = await admin.from('owner_login_alerts')
    .select('session_id,user_id').eq('session_id', sessionId).eq('user_id', userId).maybeSingle();
  if (alertError || !alert) throw new Error('Owner login alert record was not created.');
  alertCreated = true;
  if (reviewFlow) {
    const { error: grantError } = await admin.from('platform_admin_grants').insert({
      user_id: userId, role: 'super_admin', active: true, granted_by: userId,
    });
    if (grantError) throw new Error('Temporary owner grant setup failed.');
    const memberEmail = `m2-review-${randomBytes(8).toString('hex')}@example.invalid`;
    const { data: member, error: memberError } = await admin.auth.admin.createUser({
      email: memberEmail, password: `${randomBytes(36).toString('base64url')}aA1!`, email_confirm: true,
      user_metadata: { m2_temporary_review_fixture: true },
    });
    if (memberError || !member.user) throw new Error('Temporary applicant setup failed.');
    memberId = member.user.id;
    const { data: application, error: applicationError } = await admin.from('artist_applications').insert({
      user_id: memberId,
      display_name: 'Synthetic Review Artist',
      portfolio_url: 'https://example.invalid/portfolio',
      statement: 'This synthetic artist application exists only to verify owner review, access and suspension routes in the isolated M2 test project.',
    }).select('id').single();
    if (applicationError || !application) throw new Error('Temporary application setup failed.');

    const page = await fetch(`${baseUrl}/admin/applications`, { headers: { cookie: cookieHeader }, redirect: 'manual' });
    reviewPageStatus = page.status;
    if (page.status !== 200) throw new Error(`Owner review page returned HTTP ${page.status}.`);
    const queue = await fetch(`${baseUrl}/api/admin/artist-applications`, { headers: { cookie: cookieHeader } });
    queueStatus = queue.status;
    const queueBody = await queue.json().catch(() => ({}));
    if (queue.status !== 200 || queueBody.applications?.length !== 1 || queueBody.applications[0].id !== application.id) {
      throw new Error('Owner review queue did not contain the temporary application.');
    }
    const decision = await fetch(`${baseUrl}/api/admin/artist-applications/${application.id}/decision`, {
      method: 'POST', headers: { cookie: cookieHeader, origin: baseUrl, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approved', reason: 'Synthetic portfolio review' }),
    });
    decisionStatus = decision.status;
    if (decision.status !== 200) throw new Error(`Owner approval returned HTTP ${decision.status}.`);
    const suspension = await fetch(`${baseUrl}/api/admin/artist-access/${memberId}`, {
      method: 'POST', headers: { cookie: cookieHeader, origin: baseUrl, 'content-type': 'application/json' },
      body: JSON.stringify({ state: 'suspended', reason: 'Synthetic moderation review' }),
    });
    suspensionStatus = suspension.status;
    if (suspension.status !== 200) throw new Error(`Owner suspension returned HTTP ${suspension.status}.`);
    const { data: access, error: accessError } = await admin.from('artist_access').select('status').eq('user_id', memberId).single();
    if (accessError || access.status !== 'suspended') throw new Error('Suspended artist access was not stored.');
  }
} catch (cause) {
  failure = cause instanceof Error ? cause.message : 'Owner login verification failed.';
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolvePromise) => {
      const timeout = setTimeout(resolvePromise, 5000);
      server.once('exit', () => { clearTimeout(timeout); resolvePromise(); });
    });
  }
  if (created && userId) {
    if (memberId) {
      await admin.from('artist_access_events').delete().eq('user_id', memberId);
      await admin.from('artist_access').delete().eq('user_id', memberId);
      await admin.from('artist_applications').delete().eq('user_id', memberId);
      await admin.from('member_profiles').delete().eq('user_id', memberId);
      await admin.auth.admin.deleteUser(memberId);
    }
    await admin.from('platform_admin_grants').delete().eq('user_id', userId);
    if (sessionId) await admin.from('owner_login_alerts').delete().eq('session_id', sessionId).eq('user_id', userId);
    await admin.auth.admin.deleteUser(userId);
  }
}

const { data: finalUsers } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
const { count: finalAlerts } = await admin.from('owner_login_alerts').select('*', { count: 'exact', head: true });
console.log(JSON.stringify({
  projectRef: expectedProjectRef,
  mfaAssuranceLevel: assurance,
  bootstrapStatus,
  bootstrapFailure,
  cookieClaimsAal,
  cookieAssuranceLevel,
  ownerSessionRouteStatus: routeStatus,
  reviewPageStatus,
  queueStatus,
  decisionStatus,
  suspensionStatus,
  alertRecordCreated: alertCreated,
  temporaryAuthUserRemoved: !finalUsers?.users?.some((user) => user.id === userId),
  remainingAuthUsers: finalUsers?.users?.length ?? null,
  remainingOwnerLoginAlerts: finalAlerts ?? null,
  databaseTarget: 'M2 test project only',
  failure,
}));
if (failure || finalUsers?.users?.some((user) => user.id === userId) || (finalAlerts ?? 0) !== 0) process.exitCode = 1;
