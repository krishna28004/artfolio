# Hosted baseline reconciliation

30 October 2026. M1 baseline assessment complete, with unresolved production-change gates recorded. The owner supplied the complete read-only query result, owner-account confirmation, production flag status, deployment screenshot, and current backup facts. Completion means the baseline and its limitations are documented; it does not establish recovery readiness, full security assurance, or production release approval.

## Owner-confirmed deployment and recovery facts

- The sole confirmed Supabase Auth account is the owner's current Studio account, confirmed by the owner. Its immutable UUID has not been independently verified for future privileged provisioning; do not use the unrelated legacy user ID.
- Owner verified Vercel Production `ARTFOLIO_COMMISSIONS_ENABLED=true`. Owner confirmed `ARTFOLIO_PAYMENTS_ENABLED` is absent. These supersede historical instructions claiming both deployed flags are false; those instructions remain recommendations, not observed configuration.
- The supplied screenshot shows a Ready Production deployment on `main` at `f91ae19` (spacebar jump). This commit exists locally as `f91ae193d9dd5a812fbde0d9e4db9cdf046daacc`. Inspection of its release-control helper confirms payment checkout requires the exact string `true`, so the absent flag disables it according to that code. Actual runtime checkout was not exercised. Commission submissions additionally depend on `commission_intake_settings.accepting_requests`, which the aggregate export did not report.
- Local branch HEAD is `886b8de`, so deployment and local checkout revisions differ. Reconcile this intentionally before code rollout; do not reset or overwrite existing exhibition changes.
- Supabase Free plan; scheduled/automatic daily project backups unavailable. Manual backup existence is unknown and unverified. No successful restoration test has been performed or evidenced. Earlier partial-export documentation does not establish a complete recoverable backup.
- Owner explicitly prohibits production migrations and destructive database operations. Do not initiate them. Recommend a manual backup and restore into a separate disposable target before risky schema changes.

## Free plan and recovery recommendation

Official sources checked 30 October 2026: [pricing](https://supabase.com/pricing), [backups](https://supabase.com/docs/guides/platform/backups), [manual backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), and [database/disk usage](https://supabase.com/docs/guides/platform/database-size). Free is suitable for the present small pilot; it supports the needed identity/database model. Current pricing lists 500 MB database, 1 GB file storage, 5 GB egress plus 5 GB cached egress, 50,000 MAU, two active projects, inactivity pausing after one week, and no included automatic backups. These are limits to monitor, not evidence of current resource utilization. Counted rows alone cannot prove disk or bandwidth headroom. Image transformations are not included, so plan efficient derivatives without assuming that service is free.

Reuse the existing recovery workflow with these additional execution gates:

1. In a separately approved recovery milestone, verify installed tooling, source version, exact project/branch, and a fresh metadata/count inventory. Do not install Docker or large dependencies as an incidental step.
2. Make a supported logical capture of roles, schema, and data, plus actual migration history and reviewed Auth/Storage customizations/configuration coverage. A public-table CSV or migration SQL file is not a complete backup. Verify which Auth records and managed-schema customizations the chosen dump actually includes. Keep credentials out of commands/logs shared in reports.
3. Store the encrypted capture outside Git, with a second protected off-device copy, checksums, capture timestamp, tool versions, and a coverage manifest. A checksum establishes integrity, not restorability.
4. Recheck Storage object counts at capture time; the current three buckets are empty. Database backups do not include Storage file bytes. Preserve external/static artwork originals separately and export any later Storage files privately.
5. Restore only to a separately confirmed fresh disposable target. Account for the two-active-project Free limit; never delete/reset an existing project to make room without separate authorization. Disable outgoing email, payment, webhook, and job activity on the rehearsal target to avoid restored records triggering real side effects.
6. Verify row counts/references, public artwork IDs, privileges/RLS, function behavior, Auth coverage and recovery behavior, bucket settings, and application reads. Record failures, restore duration, and missing configuration. Keep production migration permission blocked until the required evidence passes and owner explicitly approves the exact operation.

Start with weekly captures while data changes slowly, plus a fresh capture before any schema change; increase frequency with artist uploads and inquiries according to acceptable data loss. Consider upgrading when quota headroom, reliable availability, backup automation, or operational burden justifies it; revenue is not the sole trigger. Pro's managed backups still do not replace separate Storage file protection or a tested recovery procedure.

## Supplied snapshot and verification

Source: owner-provided JSON result captured on 30 October 2026 at 19:46:13 Asia/Calcutta. The result reports execution role `postgres` and transaction `read_only=on`. Attachment SHA-256: `95A4157947CC52C598FF1AB7D6228DAECCE6D7D71DEB1AB6F4334AB26422266C`. The snapshot was parsed locally; no further hosted SQL ran during this review. Raw output is not copied into the repository.

The result contains 18 public tables, 177 columns, 50 indexes, 58 constraints, 24 public/Storage policies, 27 public/private functions, and 354 effective client column-privilege entries. All directly declared public tables and indexes in the 15 repository migration files are represented. This is an object-name comparison, not proof of identical SQL bodies, defaults, or index/constraint semantics.

| Area | Captured fact | Interpretation |
| --- | --- | --- |
| Migration history | Only versions `20260923000000`, `20260924000000`, `20260924010000`, `20260924020000` recorded | Agrees with documented SQL Editor history gap; do not replay the 11 later files or manufacture history |
| Artworks | 10 rows, all published and available; zero active/draft slot collision groups | Existing portfolio must be preserved; rows and images were not exported |
| Commissions and finance | One commission, zero payment rows, zero refund rows | Preserve the existing inquiry; empty ledger does not prove no gateway activity or no legacy financial data |
| Auth | One confirmed Auth account; one legacy `users` row; zero matching IDs | Legacy row is not the Auth identity; founder mapping remains a separate private verification |
| Legacy `users` | Exactly `id uuid`, `created_at timestamptz`, `name text`; primary key only; no outgoing/incoming FK in returned public constraints; no user trigger in returned public trigger list | Preserve as read-only legacy data; do not automatically relabel it as member profile |
| Storage | Public artworks bucket and two private buckets have expected flags/MIME limits; all three object counts zero | No Supabase object migration needed at capture time; artwork image URLs can still refer to external/static media |
| Table RLS | Enabled on all 18 public tables; force RLS false | Owner/service bypass is intentional here; this is not artist isolation |
| Client table/column grants | No anon/authenticated table-wide access; only 23 public artwork columns readable per role; no column writes; draft placement excluded | Table-wide SELECT false does not mean the catalog is unreadable: column grants supply its read access |
| Private/legacy client data | No anon/authenticated column reads on private or legacy public tables | Positive privilege evidence; future profile policies must not open the old legacy table accidentally |
| Functions | No listed public/private function executable by anon/authenticated; eight private implementations not service-callable; all listed definers use empty search path | Matches the intended wrapper boundary; function body behavior was not tested |
| Policies | Restrictive legacy/private policies coexist with older broad permissive legacy policies | Broad old policy names do not establish exposure when privileges are revoked and restrictive policies apply; exact predicates were intentionally omitted from the export |

## Reuse and migration decisions

1. Preserve `public.users` as legacy. Recommend a distinct member-profile structure keyed to `auth.users.id` in M2; it fills an identity relationship the current table does not provide. Do not copy the legacy UUID into Auth or grant it Super Admin authority.
2. Extend `artworks` with a staged owner reference in M3 while retaining IDs, publication/sale fields, and museum indexes. The captured table still has no artist owner FK. Founder backfill requires verified Auth identity first.
3. Keep commission and financial structures unchanged in the identity milestone. One existing commission requires a preservation check even with zero current ledger rows.
4. Create new reviewed forward migrations after reconciling deployment method with the existing SQL Editor execution ledger. The observed later objects establish that the CLI's four versions are not a reliable replay list. The exhibition function signature is present, but its coordinate-preserving body has not been independently verified from this export.

## Executed checks and acceptance

Fifteen automated local assertions passed against the supplied snapshot: read-only marker, section/table/history shape, RLS enablement, absence of client table/column writes, public column read scope, draft placement exclusion, function execution restrictions, empty definer search paths, collision counts, private bucket flags, and empty object counts. A source-object name comparison found no missing directly declared migration tables or indexes. These are evidence-analysis checks; no impersonated-role requests, actual Storage access, MFA lifecycle, application tests, build, or financial tests were executed.

| M1 criterion | Status |
| --- | --- |
| Project target and migration-history discrepancy identified | Met, using observed dashboard identity and supplied snapshot; SQL bodies/history bytes not certified |
| Legacy profile reuse decision | Met: preserve legacy, propose Auth-keyed member profile |
| Public schema/constraints/indexes/grant metadata and aggregate counts | Met for exported scope |
| Bucket metadata/object counts | Met; real Storage policies/access not exercised |
| Founder account mapping | Owner confirmed current account; immutable UUID and live MFA/recovery checks remain a provisioning gate |
| Deployed revision and commission/payment flags | Owner/screenshot evidence recorded above; runtime behavior not independently exercised |
| Backup/restore posture | Assessed: manual backup unverified, no tested restore; production-change blocker recorded |

M1 meets baseline-assessment acceptance criteria with the limitations above. M2 remains unstarted and requires explicit approval. A recovery rehearsal is recommended as a separate M1R milestone before risky schema execution. This report does not silently waive backup, identity provisioning, deployment reconciliation, or real access-testing gates.

## Earlier dashboard observations (history)

- The owner opened a signed-in Supabase dashboard in Chrome. The selected project displays the existing project name and `main` with a `PRODUCTION` label.
- A private comparison of the visible project reference with the local configured Supabase URL returned a match. No key, project reference, email address, or user ID is copied into this report.
- The public Table Editor lists 18 tables: `artwork_views`, `artworks`, `artworks_legacy_20260924`, `audit_logs`, `commission_events`, `commission_files`, `commission_intake_events`, `commission_intake_settings`, `commission_refunds`, `commissions`, `commissions_legacy_20260924`, `exhibition_settings`, `notification_jobs`, `owner_login_alerts`, `payment_events`, `payments`, `quote_templates`, and `users`.
- The already-open `users` table shows one record and columns `id uuid`, `created_at timestamptz`, and `name text`. This does not establish that the ID references Auth, that these are all columns, or that it is suitable as the future member profile. Constraints, triggers, grants, dependencies, and policies still require inspection.
- A boolean-only check found neither local commission nor payment release flag explicitly set to `false`. This is not evidence that either is enabled, and says nothing about deployed environment settings. No environment file was modified or its values printed.
- The old readiness checklist contains dated statements that conflict with the later 16 October runbook, including whether forward fixes reached production. Treat those older sections as historical; determine current status from hosted metadata.

## Inspection failure and scope

The dashboard accessibility tree could be read. Attempts to navigate to SQL Editor failed with `coordinate input geometry is unavailable`, then window minimization or user-input-interruption errors. Supported activation and window-handle refresh did not restore reliable interaction. No SQL query was entered or executed, and no dashboard configuration or data mutation occurred.

## Initial checklist before snapshot (superseded by assessment above)

1. Actual recorded migration versions versus execution ledger and source schema.
2. Complete columns, foreign keys, indexes, triggers, grants, RLS, and function privileges, including the legacy `users` table.
3. Auth account counts and a private verified founder identity mapping; MFA and recovery readiness.
4. Artwork/publication/slot aggregates and commission/payment counts without exporting private rows.
5. Bucket public flags, object counts, policies, and private draft exposure checks.
6. Deployment revision and actual hosted release flags, plus recoverable backup and restore evidence.

M2 remains unstarted. The snapshot resolves the database metadata portion of this earlier checklist. No new milestone approval is needed to finish M1.

## Manual fallback after repeat browser failure

The owner authorized another uninterrupted attempt. Accessibility reads succeeded, but typing/navigation and window raising did not change the observed page; screenshot capture also timed out. This is an unresolved browser-helper problem and is not evidence of owner interruption.

Prepared `supabase/verification/multi-artist-baseline-readonly.sql` as a single-result manual handoff. It wraps metadata and aggregate queries in a read-only transaction with a local 20-second timeout. It exports no row content, Auth IDs, emails, object paths, tokens, or credentials. The owner subsequently ran it and supplied the result assessed above. Founder identity, recovery evidence, exact policy predicates, deployed flags, and backup readiness still need private review beyond this aggregate result.
