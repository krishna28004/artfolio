// Offline only. Model the restored M2-first test project before planning an upgrade.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootstrap, files, repo } from "./local-postgres-fixture.mjs";
const db = await PGlite.create();
try {
  await db.exec(bootstrap);
  const m2 = "20261031010000_member_artist_admission.sql";
  const order = [m2, ...files.filter(f => f !== m2)];
  for (const file of order) {
    try {
      await db.transaction(tx => tx.exec(readFileSync(resolve(repo,"supabase/migrations",file),"utf8")));
      console.log("PASS",file);
    } catch (error) {
      console.error("STOP",file,error.code || "SQL",error.message);
      process.exitCode=1;
      break;
    }
  }
} finally { await db.close(); }
