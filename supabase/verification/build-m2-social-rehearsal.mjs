// Generates a transaction that always rolls back. Paste only into artfolio-m2-test.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { files, repo } from "./local-postgres-fixture.mjs";
const m2 = "20261031010000_member_artist_admission.sql";
const ordered = files.filter(f => f !== m2 && f !== "20261015000000_owner_portal_login_controls.sql");
const guard = `DO $guard$
BEGIN
  IF current_user <> 'postgres' OR
    (SELECT array_agg(c.relname::text ORDER BY c.relname::text)
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p'))
    IS DISTINCT FROM ARRAY['artist_access','artist_access_events','artist_applications',
      'member_profiles','owner_login_alerts','platform_admin_grants']::text[]
  THEN RAISE EXCEPTION 'Unexpected baseline. Stop and inspect the test project'; END IF;
  IF EXISTS (SELECT 1 FROM public.artist_access) OR EXISTS (SELECT 1 FROM public.artist_applications)
    OR EXISTS (SELECT 1 FROM public.platform_admin_grants) OR EXISTS (SELECT 1 FROM public.artist_access_events)
  THEN RAISE EXCEPTION 'Test baseline contains admission activity. Review before rehearsal'; END IF;
END $guard$;`;
const parts = ordered.map(file => {
  const sql = readFileSync(resolve(repo,"supabase/migrations",file),"utf8");
  // Only standalone transaction statements are removed. PL/pgSQL blocks remain intact.
  const body = file === "20261212000000_artist_profile_moderation_hold.sql" ||
    file === "20261213000000_versioned_artist_publication.sql"
    ? sql.replace(/^(\s*)BEGIN\s*;/m, "$1").replace(/^\s*COMMIT\s*;\s*$/m, "")
    : sql;
  return "-- " + file + "\n" + body;
});
const output = ["-- TEST PROJECT ONLY: lusshzmyivdwnailwalv. This rehearsal ends in ROLLBACK.",
  "BEGIN;", "SET LOCAL lock_timeout='5s';", "SET LOCAL statement_timeout='120s';", guard, ...parts,
  `DO $verify$
  BEGIN
    IF to_regprocedure('public.following_feed(timestamp with time zone,text)') IS NULL
      OR to_regprocedure('public.my_member_activity(timestamp with time zone,text)') IS NULL
      OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname IN
          ('artist_follows','member_marks','artwork_comments','member_activity_reads') AND NOT c.relrowsecurity)
    THEN RAISE EXCEPTION 'Social verification failed'; END IF;
  END $verify$;
  SELECT 'rollback rehearsal passed' AS result,
    to_regprocedure('public.following_feed(timestamp with time zone,text)') IS NOT NULL AS feed_ready,
    to_regprocedure('public.my_member_activity(timestamp with time zone,text)') IS NOT NULL AS activity_ready,
    (SELECT count(*) FROM public.artworks) AS catalog_rows;`, "ROLLBACK;",
  `SELECT 'rollback complete' AS result,
    to_regclass('public.artworks') IS NULL AS baseline_restored,
    to_regclass('public.member_profiles') IS NOT NULL AS members_retained;`].join("\n\n");
mkdirSync(resolve(repo,".tmp"),{recursive:true});
writeFileSync(resolve(repo,".tmp/m2-social-rollback.sql"),output,"utf8");
console.log("Created .tmp/m2-social-rollback.sql (rollback only)");
