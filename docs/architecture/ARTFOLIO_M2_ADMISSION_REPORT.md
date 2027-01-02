# M2 member identity and artist admission — local implementation report

Date: 31 October 2026. Status updated 6 November 2026: **M2 isolated acceptance criteria met; Production rollout remains gated by recovery evidence**.

Latest hosted evidence supersedes the historical local-only limitations below: [M2 hosted verification](ARTFOLIO_M2_HOSTED_VERIFICATION.md). The isolated test schema has five RLS admission tables and no remaining test accounts or grants. Real Auth/API/browser member checks, signup email confirmation, owner MFA/login alert, owner review page, approval API and suspension API passed. Visual review button clicks were not separately exercised. Production remains gated.

## Completed

- Added a member model that reuses each person's Supabase Auth identity with a separate Auth-keyed `member_profiles` record. The legacy `public.users` table is untouched.
- Added artist application history, explicit active/suspended/revoked access, a separately provisioned Super Admin grant and reasoned access events in a forward-only SQL migration.
- Added member sign-up/sign-in, email confirmation return route, application submission/status/withdrawal UI and APIs, an owner review queue, and suspend/reactivate/revoke controls.
- Kept `ARTFOLIO_MEMBERS_ENABLED` and `ARTFOLIO_ARTIST_APPLICATIONS_ENABLED` closed unless explicitly set to `true`. The public navigation link appears only when members are enabled. The SQL grants deny direct client application creation, so the flag cannot be bypassed with a direct PostgREST insert.
- Kept existing owner email, MFA, active-session and login-alert authorization. Admission decisions additionally require a human session (`source=session`) and an active immutable UUID grant. Machine admin keys cannot decide or suspend artists.

## Changed modules

Migration: `supabase/migrations/20261031010000_member_artist_admission.sql` (local only). Types: `src/types/supabase.ts`. Member module: `src/features/members`. Routes: `src/app/api/artist/application`, `src/app/api/admin/artist-applications`, `src/app/api/admin/artist-access`, `src/app/auth/member/callback`. UI: `src/app/apply`, `src/app/admin/applications`, navigation components and root layout. Test: `tests/artist-admission.test.ts`; test script in `package.json`.

## Checks actually executed

- `npx tsc --noEmit`: passed.
- Focused ESLint on new member, route, page and type modules: passed after fixing effect scheduling.
- Direct Node admission tests: 4 passed, 0 failed. Tests cover validation, SQL privilege guardrails, and rejection of legacy machine admin keys at decision and suspension routes.
- Existing direct Node owner recovery tests: 5 passed, 0 failed.
- Existing direct Node Supabase security tests: 24 passed, 0 failed.
- `git diff --check`: passed (only line-ending notices).
- The standard Node `--test` runner could not spawn a worker in the restricted Windows environment (`EPERM`); the same admission file passed when executed directly.
- `npm run build` reached Turbopack but failed only because the restricted environment could not fetch the existing Inter and Playfair Google fonts. No application compile diagnostic appeared; this is **not** a passing build.

## Security review and limits

No Production or Rehearsal SQL was executed for M2. The migration, RLS, Auth flows, email confirmation, owner MFA/login alert, and owner decision APIs were exercised against the isolated `artfolio-m2-test` project; detailed results are in the hosted verification report. The test Super Admin grant was removed during cleanup. Founder UUID provisioning still requires independently verified identity and a reviewed privileged step. The Rehearsal project contains a public-schema Production snapshot, and the prior recovery rehearsal did not restore Auth or Storage. The Production migration gate remains closed.

## Acceptance verdict and next work

M2 **meets its isolated-project acceptance criteria**. The owner review page and its APIs were checked with a real MFA session; visual button clicks were not separately tested. The member and application flags remain closed in Production, which cannot receive the migration until the recovery gate is satisfied. Next is M3 artwork ownership design and isolated implementation. No Production owner-key backfill is safe yet.
