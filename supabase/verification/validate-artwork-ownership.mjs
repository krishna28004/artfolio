// Local PostgreSQL rehearsal using synthetic Auth users and repository seed data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDatabase, repo } from './local-postgres-fixture.mjs';

const migrationName = '20261106000000_artwork_owner_reference.sql';
const migration = readFileSync(resolve(repo, 'supabase/migrations', migrationName), 'utf8');
const drafts = readFileSync(resolve(repo, 'supabase/migrations/20261106010000_artist_artwork_drafts.sql'), 'utf8');
const profiles = readFileSync(resolve(repo, 'supabase/migrations/20261107000000_artist_profiles_and_reports.sql'), 'utf8');
const mediaMigration = readFileSync(resolve(repo, 'supabase/migrations/20261107010000_artist_private_media_and_publication.sql'), 'utf8');
const backfill = readFileSync(resolve(repo, 'supabase/verification/artwork-founder-backfill.sql'), 'utf8');
const founder = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const email = 'founder@example.invalid';
const db = await createDatabase(migrationName);

const snapshot = async () => (await db.query(`
  SELECT (SELECT jsonb_agg(to_jsonb(a) - 'owner_user_id' ORDER BY id) FROM public.artworks a) AS artworks,
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.commissions c) AS commissions,
    (SELECT jsonb_agg(to_jsonb(v) ORDER BY id) FROM public.artwork_views v) AS views,
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM public.exhibition_settings e) AS exhibition
`)).rows[0];
const ownedCount = async () => (await db.query(
  'SELECT count(owner_user_id)::integer AS count FROM public.artworks',
)).rows[0].count;
const runBackfill = (accountEmail = email) => db.transaction(async tx => {
  await tx.query("SELECT set_config('artfolio.founder_user_id', $1, true), set_config('artfolio.founder_email', $2, true)", [founder, accountEmail]);
  await tx.exec(backfill);
});
const asRole = (role, sql, user = '', params = []) => db.transaction(async tx => {
  await tx.exec(`SET LOCAL ROLE ${role}`);
  await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [user, role]);
  return tx.query(sql, params);
});

try {
  await db.query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now()), ($3, $4, now())',
    [founder, email, other, 'other@example.invalid']);
  await db.exec(`INSERT INTO public.artwork_views (artwork_id, ip_hash) VALUES ('luminous-veil', 'synthetic-view');
    INSERT INTO public.commissions (idempotency_key, name, email, size, budget, message, reference_artwork_id)
    VALUES ('ownership-rehearsal', 'Collector', 'collector@example.invalid', 'A3', 'Test', 'Test', 'luminous-veil');`);
  const baseline = await snapshot();
  assert.equal(baseline.artworks.length, 10);

  await assert.rejects(db.transaction(async tx => {
    await tx.exec('GRANT UPDATE (title) ON public.artworks TO authenticated');
    await tx.exec(migration);
  }), /Unexpected client artwork grant/);
  await db.exec(migration);
  await assert.rejects(db.exec(migration), /owner reference already exists/);
  assert.equal(await ownedCount(), 0);
  assert.deepEqual(await snapshot(), baseline);
  console.log('PASS additive migration and unexpected grant guard');

  for (const role of ['anon', 'authenticated']) {
    assert.equal((await asRole(role, 'SELECT id FROM public.artworks')).rows.length, 10);
    await assert.rejects(asRole(role, 'SELECT owner_user_id FROM public.artworks'), /permission denied/);
    await assert.rejects(asRole(role, "UPDATE public.artworks SET title = 'Forbidden'"), /permission denied/);
  }
  console.log('PASS public catalog access and private ownership');

  await assert.rejects(runBackfill('wrong@example.invalid'), /Founder Auth identity/);
  await db.exec("INSERT INTO public.artworks(id,title,image_url) VALUES('extra-artwork','Extra','/test.png')");
  await assert.rejects(runBackfill(), /Artwork IDs differ/);
  await db.exec("DELETE FROM public.artworks WHERE id='extra-artwork'");
  assert.equal(await ownedCount(), 0);
  await db.query("UPDATE public.artworks SET owner_user_id=$1 WHERE id='luminous-veil'", [other]);
  await assert.rejects(runBackfill(), /Existing artwork ownership/);
  assert.equal(await ownedCount(), 1);
  await db.exec("UPDATE public.artworks SET owner_user_id=NULL WHERE id='luminous-veil'");
  console.log('PASS wrong account, changed inventory and conflicting owner guards');

  await runBackfill();
  const auditCount = async () => (await db.query('SELECT count(*)::integer AS count FROM public.audit_logs')).rows[0].count;
  const beforeRetry = await auditCount();
  await runBackfill();
  assert.equal(await auditCount(), beforeRetry);
  assert.equal(await ownedCount(), 10);
  assert.deepEqual((await db.query('SELECT DISTINCT owner_user_id FROM public.artworks')).rows, [{ owner_user_id: founder }]);
  assert.deepEqual(await snapshot(), baseline);
  await assert.rejects(db.query('DELETE FROM auth.users WHERE id=$1', [founder]), /foreign key/);
  console.log('PASS backfill and retry preserve artwork data, commissions, views and exhibition settings');

  await db.exec(drafts);
  const member = '00000000-0000-4000-8000-000000000003';
  await db.query('INSERT INTO auth.users (id) VALUES ($1)', [member]);
  await db.query("INSERT INTO public.member_profiles (user_id,display_name) VALUES ($1,'Founder'), ($2,'Other artist'), ($3,'Member')", [founder, other, member]);
  await db.query("INSERT INTO public.artist_access (user_id,status,granted_by,updated_by,status_reason) VALUES ($1,'active',$1,$1,'Test access'), ($2,'active',$1,$1,'Test access')", [founder, other]);
  const createDraft = user => asRole('authenticated', "SELECT id,title,artist,publication_status FROM public.create_artist_artwork_draft(' My draft ', NULL, NULL, NULL, NULL)", user);
  const listDrafts = user => asRole('authenticated', "SELECT id FROM public.artworks WHERE publication_status='draft'", user);
  const editDraft = (user, id) => asRole('authenticated', "UPDATE public.artworks SET title='Edited' WHERE id=$1 RETURNING id", user, [id]);
  await assert.rejects(createDraft(founder), /row-level security/);
  await db.exec('UPDATE artfolio_private.artist_draft_settings SET enabled=true');
  await assert.rejects(createDraft(member), /row-level security/);
  await assert.rejects(asRole('authenticated', "INSERT INTO public.artworks(title) VALUES ('Forbidden')", member), /row-level security/);
  assert.deepEqual((await listDrafts(member)).rows, []);
  const [first] = (await createDraft(founder)).rows;
  const [second] = (await createDraft(other)).rows;
  assert.match(first.id, /^artist-/);
  assert.deepEqual(first, { id: first.id, title: 'My draft', artist: 'Founder', publication_status: 'draft' });
  assert.deepEqual((await listDrafts(founder)).rows, [{ id: first.id }]);
  assert.deepEqual((await listDrafts(other)).rows, [{ id: second.id }]);
  assert.deepEqual((await editDraft(other, first.id)).rows, []);
  assert.deepEqual((await editDraft(founder, 'luminous-veil')).rows, []);
  assert.deepEqual((await editDraft(founder, first.id)).rows, [{ id: first.id }]);
  assert.equal((await asRole('anon', 'SELECT id FROM public.artworks')).rows.length, 10);
  await assert.rejects(asRole('authenticated', "UPDATE public.artworks SET publication_status='published' WHERE id=$1", founder, [first.id]), /permission denied/);
  await assert.rejects(asRole('authenticated', 'UPDATE public.artworks SET is_featured=true WHERE id=$1', founder, [first.id]), /permission denied/);
  await assert.rejects(asRole('authenticated', 'UPDATE public.artworks SET owner_user_id=$1 WHERE id=$2', founder, [other, first.id]), /permission denied/);
  await assert.rejects(asRole('service_role', "UPDATE public.artworks SET publication_status='published' WHERE id=$1", '', [first.id]), /needs an image/);
  assert.deepEqual((await db.query('SELECT DISTINCT actor FROM public.audit_logs WHERE target_id=$1', [first.id])).rows, [{ actor: `artist:${founder}` }]);
  await db.query("UPDATE public.artist_access SET status='suspended' WHERE user_id=$1", [founder]);
  await assert.rejects(createDraft(founder), /row-level security/);
  assert.deepEqual((await listDrafts(founder)).rows, []);
  assert.deepEqual((await editDraft(founder, first.id)).rows, []);
  await db.exec('UPDATE artfolio_private.artist_draft_settings SET enabled=false');
  assert.deepEqual((await listDrafts(other)).rows, []);
  console.log('PASS draft switch, per-artist isolation, audit attribution, protected fields and suspension');

  await db.exec(profiles);
  await db.exec(readFileSync(resolve(repo, 'supabase/migrations/20261212000000_artist_profile_moderation_hold.sql'), 'utf8'));
  await db.query("UPDATE public.artist_access SET status='active' WHERE user_id IN ($1,$2)", [founder, other]);
  await db.exec('UPDATE artfolio_private.artist_profile_settings SET enabled=true');
  const createProfile = (user, slug, name) => asRole('authenticated', `
    INSERT INTO public.artist_profiles(user_id,slug,display_name,bio,is_public)
    VALUES ($1,$2,$3,'Artist bio',false) RETURNING user_id,slug,display_name,is_public
  `, user, [user, slug, name]);
  await assert.rejects(createProfile(member, 'member-page', 'Member'), /Active artist profile access required/);
  const [firstProfile] = (await createProfile(founder, 'founder-profile', 'Founder artist')).rows;
  const [secondProfile] = (await createProfile(other, 'other-profile', 'Other artist')).rows;
  assert.equal(firstProfile.user_id, founder);
  assert.equal(secondProfile.slug, 'other-profile');
  assert.deepEqual((await asRole('authenticated', "UPDATE public.artist_profiles SET bio='Changed' WHERE user_id=$1 RETURNING user_id", other, [founder])).rows, []);
  assert.deepEqual((await asRole('anon', 'SELECT slug FROM public.artist_profiles')).rows, []);
  await asRole('authenticated', "UPDATE public.artist_profiles SET is_public=true WHERE user_id=$1", founder, [founder]);
  assert.deepEqual((await asRole('anon', 'SELECT slug FROM public.artist_profiles ORDER BY slug')).rows, [{ slug: 'founder-profile' }]);
  const [publicDraft] = (await db.query(`INSERT INTO public.artworks(id,title,image_url,owner_user_id,publication_status)
    VALUES ('m3-public-work','A published work','/public.jpg',$1,'published') RETURNING id`, [founder])).rows;
  await asRole('authenticated', "UPDATE public.artist_profiles SET is_public=true WHERE user_id=$1", other, [other]);
  const [privateDraft] = (await db.query(`INSERT INTO public.artworks(id,title,image_url,owner_user_id,publication_status)
    VALUES ('m3-private-work','B draft','/private.jpg',$1,'draft') RETURNING id`, [other])).rows;
  const publicWorks = await asRole('anon', 'SELECT id,title FROM public.get_artist_published_artworks($1)', '', [founder]);
  assert.equal(publicWorks.rows.some(work => work.id === publicDraft.id && work.title === 'A published work'), true);
  assert.equal(publicWorks.rows.some(work => work.id === privateDraft.id), false);
  assert.deepEqual((await asRole('anon', 'SELECT id FROM public.get_artist_published_artworks($1)', '', [other])).rows, []);
  await db.query(`INSERT INTO public.platform_admin_grants(user_id,role,active) VALUES ($1,'super_admin',true)`, [founder]);
  const [report] = (await db.query(`INSERT INTO public.artist_profile_reports(reporter_user_id,artist_user_id,reason,details)
    VALUES ($1,$2,'other','Synthetic policy report') RETURNING id`, [founder, other])).rows;
  await assert.rejects(asRole('authenticated', 'SELECT id FROM public.artist_profile_reports', founder), /permission denied/);
  await asRole('service_role', "SELECT public.review_artist_profile_report($1,'profile_hidden','Policy violation confirmed',$2)", '', [report.id, founder]);
  assert.deepEqual((await asRole('anon', "SELECT slug FROM public.artist_profiles WHERE user_id=$1", '', [other])).rows, []);
  assert.deepEqual((await db.query("SELECT action FROM public.audit_logs WHERE target_type='artist_profile' AND target_id=$1 ORDER BY created_at DESC LIMIT 1", [other])).rows,
    [{ action: 'artist_profile_report_profile_hidden' }]);
  const republish = () => asRole('authenticated', 'UPDATE public.artist_profiles SET is_public=true WHERE user_id=$1', other, [other]);
  await assert.rejects(republish(), /artist_profile_moderation_hold/);
  await assert.rejects(asRole('authenticated', 'UPDATE public.artist_profiles SET moderation_hidden=false WHERE user_id=$1', other, [other]), /permission denied/);
  const release = "SELECT public.release_artist_profile_hold($1,$2,'Appeal reviewed',$3)";
  const heldRevision = async () => (await db.query('SELECT updated_at::text AS rev FROM public.artist_profiles WHERE user_id=$1',[other])).rows[0].rev;
  const heldAt = await heldRevision();
  await assert.rejects(asRole('authenticated', release, other, [other, founder, heldAt]), /permission denied/);
  await assert.rejects(asRole('service_role', release, '', [other, member, heldAt]), /Platform authority required/);
  await asRole('authenticated',"UPDATE public.artist_profiles SET bio='Revised biography' WHERE user_id=$1",other,[other]);
  await assert.rejects(asRole('service_role', release, '', [other, founder, heldAt]), /Profile changed/);
  await asRole('service_role', release, '', [other, founder, await heldRevision()]);
  assert.deepEqual((await asRole('anon', 'SELECT slug FROM public.artist_profiles WHERE user_id=$1', '', [other])).rows, []);
  await republish();
  assert.equal((await asRole('anon', 'SELECT slug FROM public.artist_profiles WHERE user_id=$1', '', [other])).rows.length, 1);
  console.log('PASS moderation survives artist edits and owner release leaves the profile private until artist consent');
  await asRole('service_role', "UPDATE public.artist_access SET status='suspended' WHERE user_id=$1", '', [founder]);
  assert.deepEqual((await asRole('anon', "SELECT slug FROM public.artist_profiles WHERE user_id=$1", '', [founder])).rows, []);
  assert.deepEqual((await asRole('anon', 'SELECT id FROM public.get_artist_published_artworks($1)', '', [founder])).rows, []);
  assert.equal(privateDraft.id, 'm3-private-work');
  console.log('PASS profile ownership, active-only public visibility, safe public artwork RPC, report privacy, owner takedown and suspension');

  const third = '00000000-0000-4000-8000-000000000004';
  await db.query('INSERT INTO auth.users(id) VALUES($1)', [third]);
  await db.query("INSERT INTO public.member_profiles(user_id,display_name) VALUES($1,'Third artist')", [third]);
  await db.query("INSERT INTO public.artist_access(user_id,status,granted_by,updated_by,status_reason) VALUES($1,'active',$2,$2,'Test access')", [third, other]);
  await createProfile(third, 'third-profile', 'Third artist');
  await asRole('authenticated', "UPDATE public.artist_profiles SET is_public=true WHERE user_id=$1", third, [third]);
  await db.exec('UPDATE artfolio_private.artist_draft_settings SET enabled=true');
  await db.exec(mediaMigration);
  await db.exec(readFileSync(resolve(repo, 'supabase/migrations/20261213000000_versioned_artist_publication.sql'), 'utf8'));
  const [thirdDraft] = (await createDraft(third)).rows;
  const canManageMedia = (await asRole('service_role', 'SELECT public.can_manage_artist_media($1,$2) AS allowed', '', [third, thirdDraft.id])).rows[0].allowed;
  assert.equal(canManageMedia, false);
  await db.exec('UPDATE artfolio_private.artist_media_settings SET enabled=true');
  assert.equal((await asRole('service_role', 'SELECT public.can_manage_artist_media($1,$2) AS allowed', '', [third, thirdDraft.id])).rows[0].allowed, true);
  await assert.rejects(asRole('authenticated', 'SELECT public.can_manage_artist_media($1,$2)', third, [third, thirdDraft.id]), /permission denied/);
  await assert.rejects(asRole('authenticated', 'SELECT private_path FROM public.artist_artwork_media'), /permission denied/);
  const privatePath = `${third}/${thirdDraft.id}/private.webp`;
  const publicPath = `artists/${third}/${thirdDraft.id}/published.webp`;
  await db.query('INSERT INTO storage.objects(bucket_id,name) VALUES($1,$2),($3,$4)',
    ['artist-artwork-private', privatePath, 'artist-artwork-public', publicPath]);
  await db.query('INSERT INTO public.artist_artwork_media(artwork_id,owner_user_id,private_path,public_path) VALUES($1,$2,$3,$4)',
    [thirdDraft.id, third, privatePath, publicPath]);
  assert.equal((await db.query('SELECT artfolio_private.can_publish_artist_work($1,$2) AS allowed', [third, thirdDraft.id])).rows[0].allowed, false);
  await db.exec('UPDATE artfolio_private.artist_publication_settings SET enabled=true');
  const [work] = (await createDraft(third)).rows;
  const revision = async () => (await db.query('SELECT updated_at::text AS rev FROM public.artworks WHERE id=$1',[work.id])).rows[0].rev;
  const initial = await revision();
  const path = `${third}/${work.id}/new.webp`;
  const publishedPath = 'artists/' + path;
  const url = 'https://test.supabase.co/storage/v1/object/public/artist-artwork-public/' + publishedPath;
  const attach = 'SELECT public.attach_artist_image($1,$2,$3,$4)';
  const publish = 'SELECT public.publish_artist_draft($1,$2,$3,$4,$5,$6)';
  const args = [third,work.id,initial,path];
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('artist-artwork-private',$1)", [path]);
  await assert.rejects(asRole('authenticated',attach,third,args), /permission denied/);
  await assert.rejects(asRole('service_role',attach,'',[other,...args.slice(1)]), /Editable draft/);
  await asRole('service_role',attach,'',args);
  await assert.rejects(asRole('service_role',attach,'',args), /Draft changed/);
  const nextRevision = await revision();
  assert.notEqual(initial,nextRevision);
  const current = [third,work.id,nextRevision,path,publishedPath,url];
  await assert.rejects(asRole('authenticated',publish,third,current), /permission denied/);
  await assert.rejects(asRole('service_role',publish,'',[...args,publishedPath,url]), /Draft changed/);
  await assert.rejects(asRole('service_role',publish,'',current), /Artist publishing requirements/);
  assert.equal((await db.query('SELECT public_path FROM public.artist_artwork_media WHERE artwork_id=$1',[work.id])).rows[0].public_path,null);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('artist-artwork-public',$1)", [publishedPath]);
  await asRole('service_role',publish,'',current);
  await assert.rejects(asRole('service_role',publish,'',current), /Editable draft/);
  const result = (await asRole('anon','SELECT artist,image_url FROM public.artworks WHERE id=$1','',[work.id])).rows;
  assert.deepEqual(result,[{ artist: 'Third artist', image_url: url }]);
  assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.audit_logs WHERE target_id=$1 AND actor=$2 AND action='artist_published'", [work.id,'artist:'+third])).rows[0].n,1);
  console.log('PASS stale edits, permission checks, atomic media rollback, publication and audit attribution');
  assert.equal((await db.query('SELECT artfolio_private.can_publish_artist_work($1,$2) AS allowed', [third, thirdDraft.id])).rows[0].allowed, true);
  await assert.rejects(asRole('service_role', "UPDATE public.artworks SET image_url='https://test.invalid/wrong.webp', publication_status='published' WHERE id=$1", '', [thirdDraft.id]), /Artist publishing requirements/);
  await asRole('service_role', "UPDATE public.artworks SET image_url='https://test.supabase.co/storage/v1/object/public/artist-artwork-public/' || $2, publication_status='published' WHERE id=$1", '', [thirdDraft.id, publicPath]);
  await assert.rejects(asRole('service_role', 'UPDATE public.artist_artwork_media SET public_path=$2 WHERE artwork_id=$1', '', [thirdDraft.id, 'bad-path.webp']), /only attach to its own draft/);
  assert.deepEqual((await asRole('anon', 'SELECT id FROM public.artworks WHERE id=$1', '', [thirdDraft.id])).rows, [{ id: thirdDraft.id }]);
  await asRole('service_role', "UPDATE public.artist_access SET status='suspended' WHERE user_id=$1", '', [third]);
  assert.deepEqual((await asRole('anon', 'SELECT id FROM public.artworks WHERE id=$1', '', [thirdDraft.id])).rows, []);
  console.log('PASS private-media access gate, media privacy, explicit publish gate and suspended-publication hiding');
} finally {
  await db.close();
}
