import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const projectRef = 'lusshzmyivdwnailwalv';
const url = `https://${projectRef}.supabase.co`;
const fixturePath = resolve(root, '.m2-browser-fixture.json');
const command = process.argv[2];

function fail(message) { throw new Error(message); }
function data(result, label) {
  if (result.error) fail(`${label} failed (${result.error.code || 'no code'}).`);
  return result.data;
}
function readConfig() {
  const pairs = Object.fromEntries(readFileSync(resolve(root, '.env.m2.local'), 'utf8')
    .split(/\r?\n/).flatMap((line) => {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      return match ? [[match[1], match[2]]] : [];
    }));
  if (pairs.NEXT_PUBLIC_SUPABASE_URL !== url || !pairs.SUPABASE_SERVICE_ROLE_KEY) fail('Refusing an unpinned M2 project.');
  return pairs;
}

async function main() {
  if (!['create', 'inspect', 'cleanup'].includes(command)) fail('Use create, inspect or cleanup.');
  const config = readConfig();
  const admin = createClient(url, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (command === 'create') {
    if (existsSync(fixturePath)) fail('Existing browser fixture must be cleaned up first.');
    const users = data(await admin.auth.admin.listUsers({ page: 1, perPage: 1 }), 'Auth preflight').users;
    if (users.length) fail('Test project has an Auth user; no fixture created.');
    for (const table of ['member_profiles', 'artist_applications', 'artist_access', 'platform_admin_grants', 'artist_access_events']) {
      const result = await admin.from(table).select('*', { count: 'exact', head: true });
      data(result, `${table} preflight`);
      if (result.count !== 0) fail(`${table} is not empty; no fixture created.`);
    }
    const runId = randomBytes(9).toString('hex');
    const email = `artfolio-m2-browser-${runId}@example.invalid`;
    const password = randomBytes(30).toString('base64url');
    const created = data(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Synthetic member creation');
    if (!created.user?.id) fail('Synthetic member creation did not return an ID.');
    writeFileSync(fixturePath, JSON.stringify({ projectRef, userId: created.user.id, email }), { flag: 'wx' });
    console.log(JSON.stringify({ created: true, projectRef, email, password }));
    return;
  }

  if (!existsSync(fixturePath)) fail('No browser fixture to clean up.');
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
  if (fixture.projectRef !== projectRef || !/^artfolio-m2-browser-[a-f0-9]{18}@example\.invalid$/.test(fixture.email)) {
    fail('Fixture identity mismatch; nothing was deleted.');
  }
  const user = data(await admin.auth.admin.getUserById(fixture.userId), 'Fixture identity lookup').user;
  if (user?.email !== fixture.email) fail('Auth user does not match the fixture; nothing was deleted.');
  const id = fixture.userId;
  if (command === 'inspect') {
    const applications = data(await admin.from('artist_applications').select('status').eq('user_id', id), 'Application inspection');
    const profiles = data(await admin.from('member_profiles').select('user_id').eq('user_id', id), 'Profile inspection');
    console.log(JSON.stringify({ projectRef, syntheticMemberExists: true, profileCount: profiles.length,
      applicationStatuses: applications.map((application) => application.status), databaseWrites: false }));
    return;
  }
  for (const [table, column] of [
    ['artist_access_events', 'user_id'], ['artist_access_events', 'actor_id'],
    ['artist_access', 'user_id'], ['artist_applications', 'user_id'],
    ['platform_admin_grants', 'user_id'], ['member_profiles', 'user_id'],
  ]) {
    data(await admin.from(table).delete().eq(column, id), `${table} cleanup`);
  }
  data(await admin.auth.admin.deleteUser(id), 'Synthetic member cleanup');
  unlinkSync(fixturePath);
  console.log(JSON.stringify({ cleaned: true, projectRef, syntheticUserRemoved: true }));
}

main().catch((error) => { console.error(`M2 browser fixture stopped: ${error.message}`); process.exitCode = 1; });
