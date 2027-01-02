// Test-only installation package derived from the verified rollback rehearsal.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { repo } from "./local-postgres-fixture.mjs";
execFileSync(process.execPath, [resolve(repo,"supabase/verification/build-m2-social-rehearsal.mjs")]);
const sql = readFileSync(resolve(repo,".tmp/m2-social-rollback.sql"),"utf8");
const end = sql.lastIndexOf("\n\nROLLBACK;");
if (end < 0) throw Error("Missing rollback boundary");
const install = sql.slice(0,end).replace("This rehearsal ends in ROLLBACK.","Guarded test installation.") +
  "\n\nCOMMIT;\n\nSELECT 'installation complete' AS result, " +
  "to_regprocedure('public.following_feed(timestamp with time zone,text)') IS NOT NULL AS feed_ready, " +
  "to_regprocedure('public.my_member_activity(timestamp with time zone,text)') IS NOT NULL AS activity_ready;";
writeFileSync(resolve(repo,".tmp/m2-social-install.sql"),install,"utf8");
console.log("Created guarded test installation SQL");
