import test from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../supabase/verification/local-postgres-fixture.mjs";

test("activity is private, idempotent and respects current visibility", async () => {
  const db = await createDatabase();
  try {
    const [member, other, artist] = Array.from({length:3}, () => crypto.randomUUID());
    await db.exec(`set request.jwt.claim.role='service_role';
      insert into auth.users(id,email_confirmed_at) values ('${member}',now()),('${other}',now()),('${artist}',now());
      insert into artist_access(user_id,status,granted_by,updated_by,status_reason)
        values ('${artist}','active','${other}','${other}','approved');
      insert into artist_profiles(user_id,slug,display_name,is_public) values ('${artist}','artist-one','Artist One',true);
      insert into artist_follows(member_id,artist_id,followed_at) values ('${member}','${artist}',now()-interval '1 day');
      insert into artworks(id,title,image_url,owner_user_id,publication_status)
        values ('artist-one','Drawing','https://example.invalid/img','${artist}','published');
      insert into studio_messages(id,member_id,sender,body) values(gen_random_uuid(),'${member}','studio','Private reply');`);
    const as = id => db.exec(`reset role; set role authenticated; set request.jwt.claim.role='authenticated'; set request.jwt.claim.sub='${id}'`);
    const items = async () => (await db.query("select * from my_member_activity()")).rows;
    await as(member);
    const rows = await items();
    assert.equal(rows.length,2);
    assert.ok(rows.every(r=>!r.read));
    const key = rows.find(r=>r.kind==="work").activity_key;
    for (let i=0;i<2;i++) assert.equal((await db.query("select read_member_activity($1) ok",[key])).rows[0].ok,true);
    assert.equal((await items()).find(r=>r.activity_key===key).read,true);
    await assert.rejects(db.exec("select * from member_activity_reads"));
    await as(other);
    assert.equal((await items()).length,0);
    assert.equal((await db.query("select read_member_activity($1) ok",[key])).rows[0].ok,false);
    await db.exec("reset role; set request.jwt.claim.role='service_role'; update artist_profiles set is_public=false");
    await as(member);
    assert.equal((await items()).filter(r=>r.kind==="work").length,0);
    assert.equal((await db.query("select read_member_activity($1) ok",[key])).rows[0].ok,false);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.exec("select * from my_member_activity()"));
    await assert.rejects(db.query("select read_member_activity($1)",[key]));
  } finally { await db.close(); }
});
