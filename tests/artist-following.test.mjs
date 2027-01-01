import test from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../supabase/verification/local-postgres-fixture.mjs";
import { artistReturn } from "../src/features/members/schema/destination.ts";

test("artist return accepts a slug only", () => {
  for (const slug of ["//evil.example", "../admin", "artist?next=evil", "a".repeat(81)])
    assert.equal(artistReturn(new URLSearchParams({ next: "artist", slug })), "");
  assert.equal(artistReturn(new URLSearchParams("next=artist&slug=ink-art")), "ink-art");
});

test("following is private, retry safe and removes hidden or suspended work immediately", async () => {
  const db = await createDatabase();
  try {
    const [a,b,c] = Array.from({length:3}, () => crypto.randomUUID());
    await db.exec(`set request.jwt.claim.role='service_role'; insert into auth.users(id,email_confirmed_at) values ('${a}',now()),('${b}',now()),('${c}',now());
      insert into artist_access(user_id,status,granted_by,updated_by,status_reason) values ('${b}','active','${c}','${c}','approved');
      insert into artist_profiles(user_id,slug,display_name,is_public) values ('${b}','ink-art','Ink Artist',true);
      insert into artworks(id,title,image_url,owner_user_id,publication_status)
        select 'artist-piece-'||i,'Ink '||i,'https://example.invalid/image','${b}','published' from generate_series(1,15) i;
      insert into artworks(id,title,image_url,owner_user_id,publication_status) values ('draft','Draft','','${b}','draft');
      set role service_role;`);
    const follow = async (who, on) => (await db.query("select set_artist_follow($1,$2,$3) ok",[who,b,on])).rows[0].ok;
    assert.equal(await follow(b,true), false);
    assert.equal(await follow(a,true), true);
    assert.equal(await follow(a,true), true);
    const asUser = id => db.exec(`reset role; set role authenticated; set request.jwt.claim.role='authenticated'; set request.jwt.claim.sub='${id}'`);
    const feed = async () => (await db.query("select * from following_feed()")).rows;
    await asUser(a);
    await assert.rejects(db.exec("select * from artist_follows"));
    await assert.rejects(follow(c,true));
    assert.equal((await db.query("select * from followed_artists()")).rows.length,1);
    const marks = async () => (await db.query("select * from my_artwork_marks('artist-piece-1')")).rows[0];
    await assert.rejects(db.exec("select * from member_marks"));
    await db.exec("reset role; set role service_role");
    const save = async () => (await db.query("select set_member_marks($1,array['artist-piece-1','draft'],'save',true) n",[a])).rows[0].n;
    assert.equal(await save(),1);
    assert.equal(await save(),0);
    await db.query("select set_member_marks($1,array['artist-piece-1'],'like',true)",[a]);
    await asUser(a);
    assert.equal((await marks()).saved,true);
    assert.equal((await marks()).liked,true);
    await asUser(c);
    assert.equal((await marks()).liked,false);
    assert.equal(Number((await marks()).likes),1);
    assert.equal((await db.query("select * from my_collection()")).rows.length,0);
    await asUser(a);
    assert.equal((await db.query("select * from my_collection()")).rows.length,1);
    await db.exec("reset role; set role service_role");
    await db.query("insert into artwork_comments(id,artwork_id,author_id,body) values(gen_random_uuid(),'artist-piece-1',$1,'Lovely work')",[a]);
    const comments = async () => (await db.query("select * from read_artwork_comments('artist-piece-1')")).rows;
    await asUser(a);
    assert.equal((await comments())[0].status,"pending");
    await asUser(c);
    assert.equal((await comments()).length,0);
    await assert.rejects(db.exec("update artwork_comments set status='approved'"));
    await db.exec("reset role; set role service_role; update artwork_comments set status='approved'; reset role; set role anon; set request.jwt.claim.sub=''");
    assert.equal((await comments()).length,1);
    assert.equal((await comments())[0].author_id,undefined);
    await asUser(a);
    const first = await feed();
    assert.equal(first.length,13);
    const second = (await db.query("select * from following_feed((select published_at from following_feed() offset 11 limit 1),$1)",[first[11].id])).rows;
    assert.equal(second.length,3);
    assert.equal(new Set([...first,...second].map(w=>w.id)).size,15);
    assert.ok([...first,...second].every(w=>w.id!=="draft"));
    await asUser(c);
    assert.equal((await feed()).length,0);
    await db.exec("reset role; set request.jwt.claim.role='service_role'; update artist_profiles set is_public=false; set role service_role");
    assert.equal(await follow(c,true),false);
    await asUser(a);
    assert.equal((await feed()).length,0);
    assert.equal((await db.query("select * from followed_artists()")).rows[0].slug,null);
    assert.equal((await db.query("select * from my_collection()")).rows.length,0);
    assert.equal(await marks(), undefined);
    assert.equal((await comments()).length,0);
    await db.exec("reset role; set request.jwt.claim.role='service_role'; update artist_profiles set is_public=true; update artist_access set status='suspended'");
    await asUser(a);
    assert.equal((await feed()).length,0);
    await db.exec("reset role; set role service_role");
    assert.equal(await follow(a,false),true);
    assert.equal(await follow(a,false),true);
    await db.exec("reset role; set role anon");
    await assert.rejects(feed());
  } finally { await db.close(); }
});
