// Isolated local development server using only the pinned Supabase test project.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const test = parseEnv(readFileSync(new URL("../.env.m2.local", import.meta.url), "utf8"));
if (test.NEXT_PUBLIC_SUPABASE_URL !== "https://lusshzmyivdwnailwalv.supabase.co" ||
    !test.NEXT_PUBLIC_SUPABASE_ANON_KEY || !test.SUPABASE_SERVICE_ROLE_KEY) {
  throw Error("Pinned M2 test configuration is required.");
}
const env = { ...process.env, ...test, ARTFOLIO_M2_ISOLATED_DEV:"true", ARTFOLIO_MEMBERS_ENABLED:"true",
  ARTFOLIO_ARTIST_APPLICATIONS_ENABLED:"true", ARTFOLIO_ARTIST_PROFILES_ENABLED:"true",
  ARTFOLIO_FOLLOWING_ENABLED:"true", ARTFOLIO_COMMENTS_ENABLED:"true",
  ARTFOLIO_ARTIST_MODERATION_ENABLED:"true", ARTFOLIO_COMMISSIONS_ENABLED:"false",
  ARTFOLIO_PAYMENTS_ENABLED:"false", ARTFOLIO_ARTIST_DRAFTS_ENABLED:"false",
  ARTFOLIO_ARTIST_MEDIA_ENABLED:"false", ARTFOLIO_ARTIST_PUBLISHING_ENABLED:"false" };
const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "-p", "3200"], {
  env, stdio:"inherit"
});
child.on("exit", code => process.exit(code ?? 1));
