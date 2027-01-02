import test from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../supabase/verification/local-postgres-fixture.mjs";
import { blockedMessage } from "../src/features/members/schema/message.ts";

test("message screening handles mixed scripts and ordinary artist requests", () => {
  for (const s of ["f.u.c.k", "chutiya", "बहनचोद", "send nudes", "I will kill you", "bhenchod", "মাদারচোদ", "ਭੈਣਚੋਦ", "புண்டை"]) assert.ok(blockedMessage(s), s);
  for (const s of ["Please draw a classical portrait", "मेरी पेंटिंग कब मिलेगी?", "Please revise the background"]) assert.equal(blockedMessage(s), false);
});

test("confirmed profiles, closed reviews and message isolation", async () => {
  const db = await createDatabase();
  try {
    const a = crypto.randomUUID(), b = crypto.randomUUID(), app = crypto.randomUUID();
    await db.exec(`insert into auth.users(id) values ('${a}'), ('${b}'); update auth.users set email_confirmed_at=now() where id='${a}'`);
    assert.equal((await db.query("select sticker from member_profiles")).rows.length, 1);
    await db.exec(`insert into artist_applications(id,user_id,display_name,portfolio_url,statement) values ('${app}','${a}','Artist','https://example.org',repeat('a',100))`);
    const send = user => db.exec(`insert into studio_messages(id,member_id,application_id,sender,body) values(gen_random_uuid(),'${user}','${app}','member','Hello')`);
    await db.exec("set role service_role");
    await send(a);
    await db.exec(`insert into studio_messages(id,member_id,sender,body) select gen_random_uuid(),'${a}','member',i::text from generate_series(1,65) i`);
    const count = async () => Number((await db.query("select unread from support_inbox")).rows[0].unread);
    assert.equal(await count(), 65);
    await db.exec("update studio_messages set seen_at=now() where application_id is null and body='1'");
    assert.equal(await count(), 64);
    await assert.rejects(db.exec("update studio_messages set body='edit'")); 
    await assert.rejects(send(b));
    await db.exec("update artist_applications set status='withdrawn'");
    await assert.rejects(send(a));
    await db.exec("reset role; set role authenticated");
    await assert.rejects(db.exec("select * from studio_messages"));
    await assert.rejects(db.exec("select * from support_inbox"));
    await assert.rejects(send(a));
  } finally { await db.close(); }
});
