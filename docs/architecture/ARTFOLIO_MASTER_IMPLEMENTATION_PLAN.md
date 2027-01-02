# Artfolio master implementation plan

**13 December 2026.** Follow the reviewed [production phases](PRODUCTION_PHASES.md) and [latest verification record](ARTFOLIO_ENGINEERING_PROGRESS.md). The admission rehearsal below covers M2 only. Artist publishing and moderation changes are local. The next hosted step is a read-only comparison of the test schema against the migration ledger. Keep public rollout closed until the hosted workflow and recovery checks pass.

Latest M2 hosted update, 6 November 2026: the isolated `artfolio-m2-test` (`lusshzmyivdwnailwalv`) has the five RLS admission tables and owner-session test schema. Real Auth/PostgREST/RLS checks passed for member isolation, protected decisions, concurrency, suspension and revocation. Browser application submission/withdrawal passed; a real signup email was confirmed through the corrected browser callback; the owner MFA/login alert reached the owner's inbox. A scoped owner rehearsal loaded the review page and verified queue, approval and suspension APIs. All synthetic users and rows were removed, leaving the test project empty. **M2 isolated acceptance criteria are met.** Production and Rehearsal remain unchanged; the recovery gate still blocks Production rollout. M3 artwork ownership starts with local design and implementation. See `ARTFOLIO_M2_HOSTED_VERIFICATION.md`. Historical status statements below are superseded where they differ. The owner's continuous-work instruction remains in effect.

M3 local work, 7 November 2026. The owner reference, guarded founder backfill, artist draft API, database policies, and gated `/studio` screen are implemented locally. Five isolated PostgreSQL verification groups, TypeScript check, and focused lint passed. The draft switch starts closed. Next steps are isolated hosted Auth/API verification, uploads, and publication safeguards. Production rollout remains behind the recovery gate. [Ownership design](ARTFOLIO_M3_OWNERSHIP_DESIGN.md)

M5 local profile, media and publication work, 7 November 2026. The owner can approve an artist application; active artists have local code for their text profile, private drafts, validated private image upload, and explicit publishing to a separate public derivative. Public profiles list published work, members can report profiles, and the owner can dismiss or hide a reported profile. Seven offline PGlite groups, focused source typecheck and lint pass. Migrations are not deployed to the pinned test project; all feature/database switches remain closed. The app is **not ready for real artist onboarding yet**: hosted rehearsal, direct-object takedown behavior, artwork reports, and browser journey verification are still needed. Do not deploy or change Production; the recovery gate remains unmet.

Hosted test-project preflight, 7 November 2026: read-only API inspection found the pinned `artfolio-m2-test` project has the five empty M2 admission tables but no core application tables (`artworks`, `commissions`, `payments`, `audit_logs`, `artwork_views`, `exhibition_settings`). No database changes were made. Reconcile its missing baseline and migration history before applying M3/M5 migrations; do not apply them to this partial schema.

Current update, 31 October 2026: the owner instructed continuous work without milestone approval interruptions. M2 member identity and artist admission are implemented locally with both public flags closed. Typecheck, focused lint and 33 direct Node tests passed; the restricted build could not fetch existing Google fonts. No new SQL was applied to Production or Rehearsal. M2 hosted RLS and end-to-end acceptance remain open because no disposable M2 database exists; the prior limited public-schema restore did not verify Auth or Storage. Production migration remains prohibited. See `ARTFOLIO_M2_ADMISSION_REPORT.md`. Historical status paragraphs below are superseded where they say M2 has not started or require milestone approval pauses.

Latest M1R status, 31 October 2026: encrypted Production and Rehearsal archives, TOC listings, and owner-reported off-device hashes are verified. The owner explicitly approved the limited public-schema restore into the existing rehearsal project, including replacement of its twelve reviewed rows. The guarded restore command is prepared and passed offline scope/hash/syntax/process checks; live rollback trial and COMMIT still require private local credential entry. Auth, Storage, Realtime, Vault, private implementations and migration history are excluded. A successful limited restore will establish application-schema recovery evidence only; full-project recovery remains unverified. M2 has not begun. This update supersedes historical preflight/approval statements below.

Status: Milestone 0 planning baseline, 30 October 2026. This document is a plan, not evidence that a future feature or hosted configuration works. Each milestone ends with a progress report and waits for explicit owner approval before the next milestone starts.

Execution update: M0 and M1 baseline assessment are complete. See `ARTFOLIO_HOSTED_BASELINE_RECONCILIATION.md` for the supplied metadata, confirmed owner/deployment facts, and explicit recovery gap. Preserve the unrelated legacy user table and propose an Auth-keyed member profile for M2. Production commissions are owner-reported enabled, payment flag absent; historical statements that both flags are disabled are not current observations. No production migration/destructive database operation is authorized. M1R is approved and in preflight; export tooling, source version and restore target remain unresolved (see `ARTFOLIO_M1R_RECOVERY_REPORT.md`). M2 remains unstarted.

M1R follow-up: PostgreSQL source version is confirmed by owner screenshot as 17.6. The paused `artfolio-rehearsal` project is an inspection candidate, not an approved empty restore target. Owner requires identity, contents, safe-resume and cost assessment plus explicit approval before deletion/reset/overwrite/restore. Do not infer disposability from its name or paused state.

Latest target evidence supersedes the paused/unknown state: Healthy project on Free, target PostgreSQL 17.11; exact inventory has 10 artworks, two settings rows, no checked Auth users or Storage files and no migration-history table. Treat as a conditional reuse candidate; preserve current target before proposing cleanup. External dependency and data-value confirmation plus verified backup are pending, and no target changes are approved.

Record review update: `ARTFOLIO_REHEARSAL_IMPACT_REVIEW.md` identifies all twelve current row keys, seed-field comparisons and live counts. Existing local test configuration points at rehearsal; remote deployment/Edge Function dependencies remain unknown. Owner has not determined disposability and explicitly withholds destructive/restoration approval. Continue read-only investigation and backup preparation within M1R only.

M1R tooling update: PostgreSQL 17.11 native clients are prepared and version-checked, removing the missing-client blocker without Docker. Owner is completing a private read-only database preflight. Source backup, target preservation, protected off-device copy and restoration acceptance are still open; do not treat a connection check as a completed backup or as permission to clean the candidate.

## Product contract

Artfolio becomes a curated, multi-artist art discovery platform while retaining the founder portfolio, public artwork URLs, virtual exhibition, and existing commission records. Public discovery is open. A registered member can apply for artist access using the same identity. The founder approves admission and controls platform policy, moderation, suspension, and featured placement. Approved artists manage and publish their own work under policy without per-artwork approval. Artist access is free initially. Billing is deferred until measurable value and demand justify it.

## Verified repository baseline

- Next.js App Router, TypeScript, Supabase, React Three Fiber, and server API routes are present (`package.json`, `src/app`, `src/features`).
- The public catalog reads `artworks` and filters to published rows. It currently loads the full collection (`src/features/artwork/services/artwork-service.ts`). Artwork detail URLs use the existing text ID.
- `artworks.artist` is free text, defaulting to the founder name. There is no authoritative artist-owner foreign key in the repository migrations (`supabase/migrations/20260924000000_production_schema_and_seed.sql`).
- Owner artwork writes use `verifyAdminAuth` and a service-role Supabase client. Owner authorization requires a configured email, confirmed Auth user, MFA, verified active session, and login alert for ordinary owner actions. A configured machine API key is a separate privileged bypass (`src/features/admin/utils/auth.ts`). This is not multi-user role authorization.
- Existing `draft`, `published`, and `archived` artwork states, exhibition slots, and public/private bucket definitions can be reused. A public image URL cannot be made private by changing a row status.
- The visible `/admin/artworks` page lists works and toggles publication; the API accepts creation metadata and image URLs, but there is no artist self-service upload flow. `/admin` combines owner Studio and business administration.
- Commission access for customers uses a verified email cookie, distinct from Supabase Auth; existing guest tracking and financial tables must remain valid. Intake and payments are documented as disabled pending release gates.
- Saved artwork uses browser local storage. Open member registration, artist applications, artist-owned Studio, follows, comments, reports, and moderation queues are absent from `src` and the reviewed migrations.
- The 3D exhibition is implemented, with current uncommitted changes. WallFit appears in a historical audit but no current route/component was found; do not call it implemented.
- The Supabase runbook documents production SQL Editor changes that did not register migration versions, a legacy `users` table, and incomplete restore evidence. Hosted state was not rechecked in Milestone 0.

## Critical review and design corrections

The first draft roadmap placed a broad role system and all community features too early. The revised design uses the smallest capabilities required: authenticated member as the baseline, an explicit artist-access state, and a separately protected platform-admin grant. No stored `USER` role is necessary. A moderator grant, billing tables, recommendations, messaging, and general personal collections are deferred.

The `artist` display string cannot authorize ownership. Extend `artworks` with an immutable artist owner after a data inventory; keep its current IDs and display field during transition. Keep the curated exhibition separate from the general discovery feed. Build report, takedown, and suspension controls before opening artist publication or comments. Keep the existing owner commission workflow and guest customer access until artist routing has its own regression-tested milestone.

Do not create a duplicate profile table until the hosted legacy `public.users` schema and dependencies are inspected. Do not design a production migration from local migration files alone. Do not make every owner API callable by artists: service-role calls bypass RLS and would require exhaustive explicit scoping. Prefer user-scoped access and RLS for artist resources; any service-role action must derive the actor from the session and check ownership.

## Target architecture and authorization

| Surface | Audience | Authority |
| --- | --- | --- |
| Public site | Anonymous and registered people | Published, active profiles and work only |
| Member account | Authenticated person | Own profile, saves, follows, reports, preferences |
| Artist Studio (proposed `/studio`) | Approved, active artist | Own artist profile, media, drafts, publications, collections, inquiries |
| Platform Admin (existing `/admin`, evolved) | Founder Super Admin | Applications, grants, suspension, moderation, featured placement, platform settings, audit |

Identity comes from a verified Supabase session, never request body fields. Founder authority should be bound to a verified immutable Auth user ID while preserving MFA, active-session checks, and a recovery path. Artist access has explicit states: pending, active, suspended, revoked. Application records have draft, submitted/pending, approved, rejected, and withdrawn states; every decision records actor, time, and reason. The application and access state are distinct so an application history survives suspension.

For an artist-owned row, public SELECT requires published content and active/public profile; artist private SELECT and writes require `auth.uid()` to match the owner and active artist access. A suspension blocks creator writes immediately. Admin intervention is separate, reasoned, and audited. Private draft originals stay in a private bucket under owner-scoped paths. Publication produces a public derivative; takedown hides database visibility and removes controlled public objects where possible. Third-party copies or caches cannot be guaranteed erased.

## Logical data changes, subject to hosted inventory

| Structure | Status | Purpose and relationship | Access rule |
| --- | --- | --- | --- |
| `auth.users` | Existing | One identity per person | Supabase Auth controlled |
| member profile | Proposed or reuse legacy | Display and private account preferences, 1:1 Auth user | Own write; explicit public fields |
| artist applications | Proposed | Applicant, samples, status, decisions | Applicant own read/write before submission; Admin review |
| artist access | Proposed | 1:1 user capability and suspension state | Admin-only grant/revoke; artist can read own state |
| artist profile | Proposed | Public creator identity and slug, 1:1 active artist | Artist edits allowed fields; Admin moderation override |
| platform admin grants | Proposed | Founder and later moderator authority | Privileged server/database path only |
| `artworks` | Existing, extend | Keep text ID and fields; add artist-owner FK | Published public read; private owner read/write; audited Admin override |
| artwork media | Proposed | Private original/public derivative and processing state | Owner private access; public only published derivative |
| artist collections | Proposed later in launch | Artist-owned grouping | Same owner/publication rules |
| reports and moderation actions | Proposed before launch | Evidence, case state, outcome, audit | Reporter sees own; Admin resolves |
| follows and saved artworks | Proposed after launch base | Unique member-target relationships | Member owns mutation |
| `commissions` and financial tables | Existing, extend later | Add destination artist and optional requester ID | Preserve legacy guest access and financial state machine |
| entitlements/billing | Deferred | Free defaults now; future plan-specific grants | Server enforced only when a paid product exists |

## Founder portfolio conversion

1. Inventory actual founder Auth user, artworks, IDs, image sources, commission references, and exhibition coordinates in the intended hosted project.
2. Create the founder artist profile with a stable, owner-approved slug. Keep `/artwork/[id]`, `/artworks`, and exhibition routes intact.
3. Add an initially nullable owner reference by a forward migration, backfill only inventoried founder rows, verify counts and every reference, then enforce non-null/ownership policies in a later reviewed step.
4. Keep the current artist display string until all readers use the relationship. Do not change existing artwork IDs, image URLs, publication states, or museum slots as part of ownership backfill.
5. Verify anonymous catalog, artwork details, metadata, saves, exhibition, and commission references before opening additional artist writes.

## Dependencies and parallel work

`Hosted inventory -> identity/admin grant -> artist access -> owner keys and RLS -> private media and moderation -> Studio plus discovery -> multi-artist launch -> social interaction -> artist commission routing -> monetization.`

After owner-key and publication contracts stabilize, Studio UI, public artist profiles, media processing, and performance work can proceed in parallel as engineering tasks within the same approved milestone. Database policy deployment and production activation remain sequential gates. Comments and messaging wait for report, rate-limit, and moderation capacity.

## Milestones and acceptance gates

Every milestone is independently reviewable. The engineering progress document records actual results. Completion does not authorize the next milestone.

| ID | Objective and user value | Scope / existing modules | Database, API, RLS, storage, UI | Tests and acceptance | Relative effort / rollback |
| --- | --- | --- | --- | --- | --- |
| M0 | Establish verified repository baseline and critically reviewed plan | Inspect repository, audit, docs, Git; create four architecture documents | Documentation only | Facts cited, uncertainty labeled, risk and sequence reviewed | Medium; revert only these docs if needed |
| M1 | Reconcile hosted baseline so later changes protect real data | Reuse `supabase/verification`, `docs/supabase` | Read-only hosted schema/Auth/Storage/deployment inventory; no policy or app changes | Target identity and migration ledger reconciled; legacy `users` decision; counts and restore limits recorded | Medium; no data rollback for read-only work |
| M1R | Prove a recovery path before risky schema execution | Reuse `docs/supabase/RECOVERY_WORKFLOW.md` and existing capture verification scripts after checking current compatibility | Read-only manual source capture, protected off-device copy, restore only to explicitly confirmed fresh disposable target; no production SQL mutation | Dump coverage and integrity verified; restore and access checks pass; limitations and restore duration recorded | Medium/large depending on tooling; never reset an existing project implicitly |
| M2 | One member identity and protected admission | Reuse Supabase utilities, `src/features/admin/utils/auth.ts`, `/admin` layout | Member profile, application, access/admin grant model and APIs; signup/apply/review UI; reviewed forward SQL and RLS in disposable environment | No self-grant; owner MFA remains; application transitions and suspension pass; existing owner login passes | Large; flags close signup/applications, preserve records |
| M3 | Durable artwork ownership and founder backfill | Reuse `artworks`, catalog service, existing IDs/slots | Staged owner FK, artist-scoped RLS/API, founder mapping; no broad artist access to `/api/admin` | Artist A/B DB/API isolation; founder URLs, publication, exhibition and commission references preserved | Very large; staged forward repair and feature flag |
| M4 | Safe media, basic moderation and artist publishing | Reuse publication states, Storage bucket definitions, rate limits/audit | Private upload, validation, derivative publishing, report/takedown/suspension API/UI | Private draft not anon-readable; A/B object isolation; publish and takedown tests | Very large; disable artist writes; preserve objects/evidence |
| M5 | Usable Artist Studio | Reuse owner UI patterns, artwork metadata, view telemetry | Proposed `/studio`, profile editor, artwork list/drafts/publish, basic collections, creator preferences | Artist completes first-work journey on desktop/mobile; suspended artist blocked | Large; hide Studio flag, keep data |
| M6 | Public multi-artist discovery and launch | Reuse cards, catalog, detail URLs, exhibition | Artist directory/profile, indexed paginated feed, filters, featured placement, SEO | Two artists discoverable; hidden work absent; bounded query; founder identity intact | Large; keep old routes and disable new feed if needed |
| M7 | Retention before broad social interaction | Reuse local saves and notification patterns | Account saves, follows, activity notification preferences; later likes/comments only after moderation proof | Cross-device state, deduplication, abuse limits, moderation tests | Large; disable writes, retain rows |
| M8 | Artist-specific commissions without financial regression | Reuse existing commission state machine, guest tracking, owner controls | Nullable destination artist, artist-scoped queue, availability, optional requester ID | Legacy tracking, quote, payment, refund, delayed webhook and A/B privacy pass in sandbox | Very large; separate intake flag; do not drop financial records |
| M9 | Evidence-led growth and future monetization | Reuse telemetry and analytics; verify WallFit status | Search/performance refinements, creator value metrics; entitlement boundary with free defaults; billing only by later decision | Measured value, billing operations and safe downgrade before paid launch | Large/very large; billing remains off |

For each implementation milestone, the report must include changed files, database/API effects, executed checks and results, security/regression evidence, limitations, acceptance verdict, and the next milestone. No adjacent milestones are combined for speed.

## First code milestone after M1

M2 should first deliver a small internal slice: verified member identity, application state contract, and protected decision authorization in a disposable environment. Public signup and artist access remain off until end-to-end evidence exists. Expected existing touchpoints: Supabase client/server utilities, `src/features/admin/utils/auth.ts`, `src/app/admin/layout.tsx`, `src/types/supabase.ts`, `supabase/migrations`, and `tests`. Proposed new modules: member profile/auth, application service/API/UI, reviewed migration and RLS tests. Out of scope: artwork ownership, uploads, social features, artist commissions, subscriptions, and production payment flags.

## Testing and release gates

Use focused unit tests for state transitions and validation; disposable PostgreSQL/RLS/Storage tests for anonymous/member/artist A/artist B/suspended/Admin roles; API tests for forged IDs and replay; browser tests for onboarding, Studio, discovery, reporting, and mobile/keyboard use. Preserve existing catalog, exhibition, owner Auth, commission tracking, payment/refund regression checks. Performance tests must exercise a growing synthetic catalog with bounded queries and image payloads. Run lint/typecheck/build only when relevant to the changed code and with safe local fixtures; do not infer hosted readiness from local mocks.

Production SQL, RLS/Storage policy changes, backfills, privileged account provisioning, and deployment remain explicit approval gates. New SQL must be forward-only, rehearsed against the correct disposable target, and recorded in an execution ledger that accounts for SQL Editor/CLI history drift. Do not replay earlier bundles. Keep commission and payment launch flags disabled until their separate release gates pass.

## Product decisions reserved for founder review

Confirm copyright/takedown terms, artist application and reapplication rules, public slug policy, suspension visibility, founder Auth ID, and commission policy before the corresponding migration or launch. These are business and privileged identity decisions; routine implementation details remain within the approved milestone.
## Production readiness · 12 December 2026

The [reviewed production phases](PRODUCTION_PHASES.md) govern the next implementation passes. Keep hosted changes behind the recovery and rehearsal gates. See the engineering progress log for verified results.

