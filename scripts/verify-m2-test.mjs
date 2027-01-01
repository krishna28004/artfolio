import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRef = 'lusshzmyivdwnailwalv';
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const envPath = resolve(root, '.env.m2.local');
const execute = process.argv.includes('--execute');
const statusOnly = process.argv.includes('--status');
const requiredTables = [
  'member_profiles', 'artist_applications', 'artist_access',
  'platform_admin_grants', 'artist_access_events',
];

function parseEnv(text) {
  return Object.fromEntries(text.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    return match ? [[match[1], match[2]]] : [];
  }));
}

function jwtClaims(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Configured key format is invalid.');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
}

function matchesProjectKey(token, role) {
  if (role === 'anon' && token.startsWith('sb_publishable_') && !/\s/.test(token)) return true;
  if (role === 'service_role' && token.startsWith('sb_secret_') && !/\s/.test(token)) return true;
  const claims = jwtClaims(token);
  return claims.ref === projectRef && claims.role === role;
}

function invariant(ok, message) {
  if (!ok) throw new Error(message);
}

function assertNoError(result, label) {
  if (result.error) throw new Error(`${label} failed (${result.error.code || 'no code'}).`);
  return result.data;
}

function appPayload(userId, displayName) {
  return {
    user_id: userId,
    display_name: displayName,
    portfolio_url: 'https://example.invalid/portfolio',
    statement: 'Synthetic test application for validating the isolated M2 admission controls. No real artist or portfolio data is included.',
  };
}

async function main() {
  if (!execute && !statusOnly) {
    console.log(JSON.stringify({
      mode: 'dry-run', project: 'artfolio-m2-test', projectRef,
      requiresExplicitFlag: '--execute', createsSyntheticAccounts: true,
      cleansUpSyntheticRecords: true, touchesProductionOrRehearsal: false,
    }, null, 2));
    return;
  }

  let env;
  try { env = parseEnv(readFileSync(envPath, 'utf8')); }
  catch { throw new Error('Missing private .env.m2.local. Run configure-m2-test.ps1 first.'); }
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  invariant(url === `https://${projectRef}.supabase.co`, 'Refusing a URL outside the pinned M2 test project.');
  invariant(anonKey && serviceKey, 'M2 test keys are incomplete.');
  invariant(matchesProjectKey(anonKey, 'anon'), 'Publishable/anon key format or project mismatch.');
  invariant(matchesProjectKey(serviceKey, 'service_role'), 'Secret/service key format or project mismatch.');

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const authSettings = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
  invariant(authSettings.ok, 'Publishable/anon key did not validate against the pinned M2 project.');
  await authSettings.body?.cancel();
  const adminList = assertNoError(await admin.auth.admin.listUsers({ page: 1, perPage: 1 }), 'Auth preflight');
  const buckets = assertNoError(await admin.storage.listBuckets(), 'Storage preflight');
  const counts = await Promise.all(requiredTables.map(async (table) => {
    const result = await admin.from(table).select('*', { count: 'exact', head: true });
    assertNoError(result, `${table} preflight`);
    return [table, result.count];
  }));
  if (statusOnly) {
    console.log(JSON.stringify({ projectRef, authUsersPresent: adminList.users.length > 0,
      bucketCount: buckets.length, tableRows: Object.fromEntries(counts), databaseWrites: false }, null, 2));
    return;
  }
  invariant(adminList.users.length === 0, 'Test stopped: the Auth project contains an account; no test data was created.');
  invariant(buckets.length === 0, 'Test stopped: the Storage project contains a bucket; no test data was created.');
  invariant(counts.every(([, count]) => count === 0), 'Test stopped: M2 tables contain rows; no test data was created.');

  const runId = randomBytes(10).toString('hex');
  const ids = [];
  const createdUsers = [];
  const profilesCreated = new Set();
  const results = [];
  const record = (name, ok) => { invariant(ok, `${name} assertion failed.`); results.push(name); };
  const requireRpc = async (client, fn, args, label) => {
    const result = await client.rpc(fn, args);
    if (result.error) throw new Error(`${label} failed (${result.error.code || 'no code'}).`);
    return result.data;
  };

  async function createSyntheticUser(label) {
    const email = `artfolio-m2-${runId}-${label}@example.invalid`;
    const password = randomBytes(36).toString('base64url');
    const created = assertNoError(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Synthetic Auth setup');
    ids.push(created.user.id);
    createdUsers.push(created.user.id);
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signed = assertNoError(await client.auth.signInWithPassword({ email, password }), 'Synthetic sign-in');
    invariant(signed.session && signed.user.email_confirmed_at, 'Synthetic confirmed sign-in did not complete.');
    return { id: created.user.id, client };
  }

  async function seedApplication(userId, displayName) {
    if (!profilesCreated.has(userId)) {
      assertNoError(await admin.from('member_profiles').insert({ user_id: userId, display_name: displayName }), 'Synthetic profile setup');
      profilesCreated.add(userId);
    }
    return assertNoError(await admin.from('artist_applications').insert(appPayload(userId, displayName)).select('id').single(), 'Synthetic application setup');
  }

  async function removeSyntheticData() {
    const ownPrefix = `artfolio-m2-${runId}-`;
    for (let page = 1; ; page += 1) {
      const listed = await admin.auth.admin.listUsers({ page, perPage: 100 });
      const users = assertNoError(listed, 'Synthetic cleanup inventory').users;
      for (const user of users) {
        if (user.email?.startsWith(ownPrefix) && !createdUsers.includes(user.id)) createdUsers.push(user.id);
      }
      if (users.length < 100) break;
    }
    for (const id of createdUsers) if (!ids.includes(id)) ids.push(id);
    if (!ids.length) return;
    const unique = [...new Set(ids)];
    const steps = [
      () => admin.from('artist_access_events').delete().in('user_id', unique),
      () => admin.from('artist_access_events').delete().in('actor_id', unique),
      () => admin.from('artist_access').delete().in('user_id', unique),
      () => admin.from('artist_applications').delete().in('user_id', unique),
      () => admin.from('platform_admin_grants').delete().in('user_id', unique),
      () => admin.from('member_profiles').delete().in('user_id', unique),
    ];
    for (const step of steps) {
      const result = await step();
      if (result.error) throw new Error(`Synthetic cleanup stopped (${result.error.code || 'no code'}).`);
    }
    for (const id of createdUsers) {
      const result = await admin.auth.admin.deleteUser(id);
      if (result.error) throw new Error(`Synthetic Auth cleanup stopped (${result.error.code || 'no code'}).`);
    }
  }

  let primaryError;
  try {
    const a = await createSyntheticUser('a');
    const b = await createSyntheticUser('b');
    const appA = await seedApplication(a.id, 'Synthetic Artist A');
    const appB = await seedApplication(b.id, 'Synthetic Artist B');
    const appAView = assertNoError(await a.client.from('artist_applications').select('id').eq('id', appA.id), 'Member A own application read');
    const foreignAppView = assertNoError(await a.client.from('artist_applications').select('id').eq('id', appB.id), 'Cross-member application read');
    record('member A sees own application only', appAView.length === 1 && foreignAppView.length === 0);
    const forbiddenInsert = await a.client.from('artist_applications').insert(appPayload(a.id, 'Forged application'));
    record('member cannot insert application directly', Boolean(forbiddenInsert.error));
    const foreignUpdate = assertNoError(await a.client.from('member_profiles').update({ display_name: 'Tampered' }).eq('user_id', b.id).select('user_id'), 'Cross-member profile update');
    record('member cannot update another profile', foreignUpdate.length === 0);
    const forgedGrant = await a.client.from('platform_admin_grants').insert({ user_id: a.id, role: 'super_admin', active: true });
    record('member cannot self-grant platform admin', Boolean(forgedGrant.error));
    const foreignWithdrawal = await requireRpc(a.client, 'withdraw_artist_application', { p_application_id: appB.id }, 'Foreign withdrawal');
    const ownWithdrawal = await requireRpc(a.client, 'withdraw_artist_application', { p_application_id: appA.id }, 'Own withdrawal');
    const repeatWithdrawal = await requireRpc(a.client, 'withdraw_artist_application', { p_application_id: appA.id }, 'Repeated withdrawal');
    record('withdrawal is owner-only and one-time', foreignWithdrawal === false && ownWithdrawal === true && repeatWithdrawal === false);

    const reapply = await seedApplication(a.id, 'Synthetic Artist A');
    assertNoError(await admin.from('platform_admin_grants').insert({ user_id: a.id, role: 'super_admin', active: true, granted_by: a.id }), 'Synthetic admin grant setup');
    ids.push(a.id);
    const concurrent = await Promise.all([
      admin.rpc('review_artist_application', { p_application_id: reapply.id, p_decision: 'approved', p_reason: 'Synthetic concurrent approval A', p_actor: a.id }),
      admin.rpc('review_artist_application', { p_application_id: reapply.id, p_decision: 'approved', p_reason: 'Synthetic concurrent approval B', p_actor: a.id }),
    ]);
    const wins = concurrent.filter((response) => !response.error).length;
    record('concurrent review commits exactly once', wins === 1);
    const finalState = assertNoError(await admin.from('artist_applications').select('status').eq('id', reapply.id).single(), 'Review state read');
    const access = assertNoError(await admin.from('artist_access').select('status').eq('user_id', a.id).single(), 'Approved access read');
    const events = assertNoError(await admin.from('artist_access_events').select('id').eq('application_id', reapply.id), 'Review audit read');
    record('approval creates active access and one audit event', finalState.status === 'approved' && access.status === 'active' && events.length === 1);
    const crossAccess = assertNoError(await b.client.from('artist_access').select('user_id').eq('user_id', a.id), 'Cross-member access read');
    record('artist access is isolated by member', crossAccess.length === 0);
    const directAccessChange = await a.client.from('artist_access').update({ status: 'suspended' }).eq('user_id', a.id);
    record('artist cannot directly change access status', Boolean(directAccessChange.error));

    for (const [state, reason] of [
      ['suspended', 'Synthetic policy review'],
      ['active', 'Synthetic policy review complete'],
      ['revoked', 'Synthetic access closure'],
    ]) {
      await requireRpc(admin, 'set_artist_access_state', { p_user_id: a.id, p_state: state, p_reason: reason, p_actor: a.id }, `Access ${state}`);
    }
    const revoked = assertNoError(await admin.from('artist_access').select('status').eq('user_id', a.id).single(), 'Revoked access read');
    const locked = await admin.rpc('set_artist_access_state', { p_user_id: a.id, p_state: 'active', p_reason: 'Invalid reopen', p_actor: a.id });
    record('suspend/reactivate/revoke works and revoked access stays closed', revoked.status === 'revoked' && Boolean(locked.error));

    const rejection = await admin.rpc('review_artist_application', { p_application_id: appB.id, p_decision: 'rejected', p_reason: 'Synthetic rejection test', p_actor: a.id });
    assertNoError(rejection, 'Synthetic rejection');
    const rejectedAccess = await admin.from('artist_access').select('user_id').eq('user_id', b.id);
    assertNoError(rejectedAccess, 'Rejected artist access check');
    record('rejection does not grant artist access', rejectedAccess.data.length === 0);
  } catch (error) {
    primaryError = error;
  } finally {
    try { await removeSyntheticData(); }
    catch (cleanupError) {
      if (primaryError) primaryError.message += ` Cleanup also needs attention: ${cleanupError.message}`;
      else primaryError = cleanupError;
    }
  }
  if (primaryError) throw primaryError;
  console.log(JSON.stringify({
    project: 'artfolio-m2-test', projectRef, syntheticAuthUsersRemoved: createdUsers.length,
    syntheticRowsRemoved: true, checks: results, productionTouched: false, rehearsalTouched: false,
  }, null, 2));
}

main().catch((error) => {
  console.error(`M2 test verification stopped: ${error.message}`);
  process.exitCode = 1;
});
