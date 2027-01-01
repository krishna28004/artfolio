import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { bootstrap, repo } from "./local-postgres-fixture.mjs";
const db = await PGlite.create();
try {
  await db.exec(bootstrap);
  await db.exec(readFileSync(resolve(repo,"supabase/migrations/20261031010000_member_artist_admission.sql"),"utf8"));
  await db.exec(readFileSync(resolve(repo,"supabase/migrations/20261015000000_owner_portal_login_controls.sql"),"utf8"));
  const sql = readFileSync(resolve(repo,".tmp/m2-social-rollback.sql"),"utf8");
  const results = await db.exec(sql);
  const summary = results.flatMap(r=>r.rows || []).find(r=>r.result==="rollback rehearsal passed");
  assert.ok(summary?.feed_ready && summary?.activity_ready);
  assert.equal(Number(summary.catalog_rows),10);
  const {rows} = await db.query("select to_regclass('public.artworks')::text as artworks, to_regclass('public.member_profiles')::text as members");
  assert.equal(rows[0].artworks,null);
  assert.equal(rows[0].members,"member_profiles");
  console.log("PASS guarded upgrade and full rollback; M2 baseline retained");
} catch (error) {
  console.error("FAIL", error.code, error.message);
  process.exitCode=1;
} finally { await db.close(); }
