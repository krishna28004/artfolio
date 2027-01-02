# M2 hosted database verification

## Live Auth and API verification — 6 November 2026

The owner configured existing Publishable and Secret keys privately for the pinned `artfolio-m2-test` project. The helper returned `configured: true` and `keysValidatedReadOnly: true`; no keys were placed in chat.

The first live verifier run stopped on a verifier bug: reapplication attempted a second `member_profiles` insert for the same synthetic user (`23505`). Its cleanup completed without an error. A separate read-only state check confirmed zero Auth users, zero Storage buckets, and zero rows across all five M2 tables. The verifier now creates a profile only once per synthetic user.

The corrected live run passed **11 checks** against real Supabase Auth and PostgREST: each member sees only their application; direct application creation, cross-member profile updates and self-admin grants are blocked; withdrawal is owner-only and one-time; concurrent approval commits once; approval creates active access and one audit event; access is isolated by member; direct access changes are blocked; suspend/reactivate/revoke transitions work and revoked access stays closed; rejection grants no artist access. Two synthetic Auth users were removed by scoped cleanup. A final independent read-only check again confirmed zero Auth users, zero Storage buckets and zero rows in all five M2 tables.

This establishes real Auth tokens, RLS and RPC behavior for the tested flows. The later browser check below covers signed-in submission and withdrawal. Email-confirmation signup and owner MFA/login-alert integration remain unverified. Production and Rehearsal were untouched. M2 acceptance remains partial.

The private `.env.m2.local` file is Git-ignored and its verified ACL grants only the current Windows user FullControl without inherited entries. A separate local Next.js instance used the pinned M2 URL, test keys, closed commission/payment flags and `.next-m2` build directory; the existing port-3000 server was left running. `/apply` rendered its member sign-in form, and unauthenticated `GET /api/artist/application` returned the expected 401 message. The isolated port-3200 server was stopped after this guest smoke check.

A later isolated browser run used one synthetic confirmed Auth member created through the test project's admin API without sending confirmation email. The member signed in through `/apply`, submitted a synthetic artist application, and saw `submitted`. An independent service-role read confirmed one profile and one `submitted` application. Browser withdrawal then showed `withdrawn`, and an independent read confirmed the database status changed. The browser signed out; ID-scoped cleanup removed the application, profile and Auth member. Final read-only inventory again returned zero Auth users, zero Storage buckets and zero rows across all five M2 tables. Server logs recorded `POST /api/artist/application` **201** and `POST /api/artist/application/withdraw` **200**. The isolated server was stopped. Signup confirmation delivery and the owner MFA/login-alert decision flow remain unverified.

## Resend delivery check — 6 November 2026

The owner configured a dedicated Resend sending key privately in `.env.m2.local`, with sender `Artfolio <notifications@artfoliostudio.me>` and recipient `krishnakumar2811004@gmail.com`. A single plain test message was accepted by Resend (HTTP 200; message ID `01a1b13e-6f96-7330-aab8-87b1d3de0b04`) and the owner confirmed it reached the inbox. The key and its value were not printed. This verifies Resend delivery configuration, not the application owner-login route.

The pinned M2 project remains empty (read-only status: zero Auth users, zero Storage buckets, and zero rows in each of the five M2 tables). The owner-login alert/MFA flow still cannot be exercised because no owner account exists in this test project and `ADMIN_EMAIL` is not configured in its local test environment. Adding the test owner identity requires a user-controlled local setup step; no owner account or database rows were created. Production and Rehearsal remain untouched.

## Owner sign-in alert check — 6 November 2026

The owner ran the existing `20261015000000_owner_portal_login_controls.sql` migration in the pinned `artfolio-m2-test` project. Before that, read-only API requests returned `PGRST205` for `owner_login_alerts` and `PGRST202` for both owner-session RPCs. Afterward, the owner verifier's schema preflight passed. The verifier used `ADMIN_EMAIL` as a temporary process setting for the supplied owner address; the protected local configuration file was not changed by the agent.

The verifier created one temporary confirmed Auth user in M2 test, signed it in with a random in-memory password, enrolled and verified TOTP, and observed AAL2 in both the Supabase client and its SSR cookie. The active-session RPC passed and the admin bootstrap endpoint returned 200. The first browser-style POST to `/api/admin/session` returned 401 because Next.js exposed `http://localhost:3227` as `req.url` while the actual request `Host` and `Origin` were `127.0.0.1:3227`. A request without `Origin` returned 200 and inserted one `owner_login_alerts` row. The origin check now also accepts a matching request `Host` with the same protocol; it still rejects a foreign host, protocol mismatch and opaque `null` origin. The final browser-style POST with `Origin` returned **200** and inserted the alert row. The route sent a Studio sign-in email through Resend, but inbox delivery of that specific alert has not yet been confirmed by the owner.

Each attempt removed its temporary Auth user and session-specific alert row. The final verifier output reported zero Auth users and zero owner-login alert rows. A separate read-only postflight found zero Storage buckets and zero rows across all five M2 tables. The isolated Next.js server was stopped. The focused `supabase-security.test.ts` suite passed **25/25**, including the origin regression; `npx tsc --noEmit` and `node --check` passed. Production and Rehearsal were not used. The owner later confirmed the Studio sign-in alert reached the inbox. Email-confirmation signup remained the next M2 check.

## Member email confirmation in progress — 6 November 2026

The pinned test project's public Auth settings returned `mailer_autoconfirm: false` and email signup enabled. A new isolated Next.js server was started on loopback port 3227 with M2 test keys and member/application flags enabled; `GET /apply` returned 200. One signup using the owner-provided inbox and a random password held only in process memory returned no Auth error, no session, and an unconfirmed Auth user. The confirmation redirect points to `http://127.0.0.1:3227/auth/member/callback`. The owner must open the confirmation email; after that, the account state and callback can be checked and the test user removed by ID. Production and Rehearsal were not used.

The owner opened the first link and saw `/apply?error=confirmation`. An independent Auth admin read showed that Supabase **had confirmed the email** and recorded a sign-in. The scripted signup used Supabase's implicit link format, which places session tokens in the URL fragment; the former server callback could not read that fragment and incorrectly displayed a failure. The confirmed test user was removed by exact ID. The callback now runs in the browser and handles PKCE `code`, signup `token_hash`, and implicit fragment tokens without logging them; it also accepts an already-confirmed browser session. A fresh signup with the same inbox returned an unconfirmed user and no session, and a second confirmation email was sent. `GET /auth/member/callback` returned 200 and focused ESLint passed. Full `tsc --noEmit` is currently blocked by stale generated `.next` route validator files referring to the removed callback route, not by a reported source error.

The owner opened the new link. A read-only Auth check showed the new account confirmed. Local server logs then recorded `/auth/member/callback` **200**, `/apply` **200**, and authenticated `GET /api/artist/application` **200**, confirming a usable member session. Read-only inventory found no M2 application/profile/access rows. The confirmed test user was deleted by exact ID, the local server stopped, and independent postflight returned zero Auth users, zero Storage buckets, and zero rows in each of the five M2 tables. The signup email and callback check now pass. The owner review UI remains the final unverified M2 interaction; no Production or Rehearsal change occurred.

An origin review found that the member application, withdrawal, owner decision and artist access POST routes used the same strict `req.url` origin comparison that failed for the local owner alert. These M2 routes now share a same-origin check that accepts the request Host when Next normalizes the internal URL, while rejecting foreign hosts, scheme changes and opaque origins. Focused admission and security tests passed **31/31**. The first focused run exposed a stale static test expectation for the verifier's existing `--status` mode; its assertion was corrected before the passing rerun. Hosted owner review UI interaction has not yet been exercised.

## Owner review acceptance — 6 November 2026

A final scoped rehearsal in `artfolio-m2-test` created a temporary confirmed owner with verified TOTP AAL2, an active owner session, a temporary Super Admin grant, and one synthetic applicant/application. A test-only login-alert row satisfied the already verified alert gate without sending another email. With real SSR session cookies, `GET /admin/applications` returned **200**, the owner queue API returned **200** with the one application, the approval API returned **200**, and the suspension API returned **200**. A separate service-role read confirmed the artist's status was `suspended`. The verifier removed the two temporary Auth users and their scoped grant, application, access, events and alert rows. Independent postflight showed zero Auth users, zero Storage buckets, and zero rows in all five M2 tables.

**M2 acceptance verdict:** the isolated test criteria are met: self-grants are blocked, owner MFA and login alert work, application transitions are atomic, suspension works, and signup/application/review entry points behave with real Auth and RLS. The owner review page loaded and its APIs were exercised; visual button interaction was not separately clicked. Public flags remain closed in Production. The recovery gate still blocks any Production schema migration or rollout. The next milestone is M3 artwork ownership design and local implementation.

## Follow-up — 6 November 2026

- Confirmed the Supabase dashboard session is active and the pinned `artfolio-m2-test` API Keys settings page opens. No key values were exposed to chat or inspected by the agent.
- The owner entered a newer `sb_publishable_` key. The first compatibility update still over-validated its opaque suffix and rejected it before network access. Updated the helper and live verifier to treat modern Publishable/Secret keys as opaque prefixes and rely on read-only requests to the pinned project for validation; secret keys are sent only in `apikey` headers during setup validation. Matching Legacy JWT pairs remain supported.
- A later screenshot showed rejection at the first hidden prompt, still before network validation or file creation. Added safe diagnostics for blank input and Publishable/Secret keys entered at the wrong prompt; the helper never echoes the key.
- The next owner screenshot showed both hidden prompts accepted, followed by a generic read-only validation failure. The helper now performs an unauthenticated connection check before requesting keys and reports whether the Publishable or Secret read-only request failed, with only an HTTP status (or lack of response). Added optional `-Clipboard` mode for terminals that cannot paste into hidden prompts; it reads each copied key after Enter and clears the clipboard immediately. The setup script parsed and its nonconnecting dry run passed. Live credential validation remains pending.
- Added `scripts/verify-m2-test.mjs` for live Auth/PostgREST/RLS, withdrawal, concurrent review, access transitions, and audit checks. It is pinned to this test project, refuses to start unless explicitly passed `--execute`, requires an empty Auth/storage/table preflight, uses synthetic `example.invalid` identities, and cleans up only rows and Auth users tied to those identities. Its dry run passed and created no records.
- Re-ran the direct admission suite: **5 passed, 0 failed**. `npx tsc --noEmit`, focused ESLint for M2 modules/tests/scripts, PowerShell 5.1 AST parsing, and setup-helper dry run passed.
- `.env.m2.local` is not present, so live checks cannot run yet. The existing `scripts/configure-m2-test.ps1 -Configure` helper remains the single private setup step; it validates the two keys against the pinned project using read-only requests before writing a user-only local file. Both rejected attempts stopped before network validation and before writing a file.
- No database or project settings were changed during this follow-up. Production and Rehearsal remain untouched.

Date: 31 October 2026. Target: **artfolio-m2-test**, reference `lusshzmyivdwnailwalv`. Status: **hosted SQL checks passed; application end-to-end acceptance pending**.

## Identity and baseline

Authenticated Supabase dashboard and owner screenshots matched the project name/reference. Read-only SQL returned PostgreSQL 17.11, zero public tables/functions, zero Auth users, zero Storage buckets, and zero Storage objects. No Production or Rehearsal connection or mutation occurred.

## Actual verification

Executed M2 DDL and synthetic Auth/application fixtures in a transaction ending with ROLLBACK. The following assertions passed:

- All five tables have RLS; security-definer functions have fixed empty search paths.
- Anonymous application reads and withdrawal execution denied.
- Member A/B application/profile reads isolated; own profile update allowed; foreign profile update affects zero rows.
- Direct client application creation, self-admin/self-artist grants, direct review RPC and direct application-status changes denied.
- Foreign withdrawal denied; own withdrawal allowed once; repeated withdrawal returns false.
- Review with an unprivileged actor denied; null reason rejected.
- Approval creates active access and one audit event together; duplicate approval rejected.
- Rejection creates no access; withdrawn application cannot be approved.
- Suspension, reactivation and revocation pass; no-op and revoked reactivation rejected.
- Expected five access events recorded for the tested transitions; inactive admin actor denied.
- Member B cannot read member A's access record.
- Missing JWT role denied after hardening checks to `auth.role() IS DISTINCT FROM ...`.

An intermediate added-regression query had a dollar-quote formatting error caused by JavaScript string replacement (`DO $` instead of `DO $$`). Corrected that query and reran successfully. This was a test-query syntax error, not a database function failure. Independent read-only inventory after the initial rollback returned zero public tables/functions, Auth users, buckets and objects.

Compared the compacted browser DDL to the canonical migration after removing comments and whitespace: both 7,642 characters, normalized SHA-256 `9b5b43d7379f4c59a01bd61b36a7e26fe44214bdcf7cfbd344105b6af569ea6d`. This checks transport equivalence and is not the raw-file checksum.

## Test schema installation

After successful rollback checks, installed only `20261031010000_member_artist_admission.sql` in the same isolated project using a separate guarded transaction. The committed result was **5 public tables, 5 RLS tables, 0 Auth users, 0 admin grants, 0 applications, and 0 artist-access rows**. Synthetic accounts/grants were discarded by the test rollback. Public Production feature flags remain closed.

Saved SQL evidence requires the owner's Supabase session:

- [Rollback verification](https://supabase.com/dashboard/project/lusshzmyivdwnailwalv/sql/2e101cfc-848f-4f21-b9e4-f299f2a4a35b). It includes an empty-schema guard, which intentionally prevents replay after installation.
- [Already-executed test-only schema install and result](https://supabase.com/dashboard/project/lusshzmyivdwnailwalv/sql/c6cae883-9904-4e5c-aeea-26a1cef4a602). Do not blindly replay the migration.

## Changed files and local checks

Hardened role comparisons in `supabase/migrations/20261031010000_member_artist_admission.sql`; updated the matching guard in `tests/artist-admission.test.ts`. Direct Node admission tests passed **4/4** after the change.

Added `scripts/configure-m2-test.ps1` for private test-only credential setup. It pins the new project, accepts existing legacy JWT anon/service-role keys at hidden prompts, rejects wrong project/role claims, validates read-only endpoints, and writes to Git-ignored `.env.m2.local` with an explicit current-user file ACL. It refuses an existing config file and removes its own incomplete file on failure. Windows PowerShell 5.1 AST parsing and the nonconnecting plan passed. Actual key capture, network validation and secret-file creation have not run. No key was collected or saved.

## Remaining acceptance and next step

These SQL tests simulate JWT claims under real PostgreSQL roles. They do not prove real Auth tokens, PostgREST behavior, browser cookies/email confirmation, concurrent sessions, or the complete owner MFA/login integration. No real founder grant has been provisioned. M2 therefore remains **partially accepted** overall. The original Production recovery/migration gate remains closed.

The dashboard session expired when opening the API-key page, and browser control then timed out. Manual sign-in is required before test application configuration can continue. Next use private test-only keys for Auth/API/browser verification; no new project or production credential is needed.
