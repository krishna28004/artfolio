# Rehearsal records and dependency review

Post-restoration outcome, 31 October 2026: after the owner's explicit target-specific approval and preservation backup, the limited Production public-schema restore committed to `artfolio-rehearsal`. The target now has 18 public tables rather than the 15 and 12 reviewed rows described below. The prior 10 artwork rows and two settings rows were replaced within a guarded transaction; Production's public snapshot includes 10 artworks, one commission, one legacy `users` row and three legacy commission rows. Read-only post-checks confirmed all 18 table counts and anonymous public/private access. Managed Auth/Storage/Vault/Realtime contents and private implementations were not restored. This paragraph supersedes pre-restore status below; the historical inventory remains the impact record.

Latest status, 31 October 2026: the owner explicitly approved the proposed limited public-schema restore after reviewing the impact. This permits replacement of the 15 public tables/application objects and twelve reviewed rows, and loading Production's 18 public tables. It does not declare the whole project disposable or authorize changes in managed schemas/private implementations. The historical inspection findings below remain the evidence. No restore has yet run.

## Evidence and method

The owner-supplied target SQL snapshot established 15 existing public tables, 12 rows total, zero checked Auth users/Storage objects, and absence of the checked cron/hook tables. A subsequent direct read-only API inspection at 18:08:52–18:09:40 UTC (23:38:52–23:39:40 Asia/Calcutta) refreshed the artwork/settings records and exact counts of all 15 public tables.

Access used the existing ignored `.env.test.local` configuration. Before requests, the configured project reference, URL hostname and credential's project/role claims were checked against the owner-nominated rehearsal project and differed from the production project observed in M1. No credential value is stored here. The file's historic disposable confirmation does not override the owner's present restriction. Only GET and HEAD requests were issued to PostgREST; no RPC or Edge Function was invoked. Production was not queried in this inspection.

## Exact nonempty tables and records

Every artwork below is by Krishna Kumar, year 2024, Pencil on Paper, A3 Sheet, published, available, with null price. Each current `created_at` and `updated_at` is `2026-10-16T09:07:02.382923+00:00`. The image references are relative repository assets, not Supabase bucket files. Actual descriptions and image paths were compared with `src/features/artwork/data/artworks.ts` and match.

| Table / primary key | Title or value | Category | Featured | Display order | Current and draft museum slot | Image filename |
| --- | --- | --- | --- | --- | --- | --- |
| `artworks` / `luminous-veil` | Luminous Veil | portrait | yes | 1 | main-west-1 | luminous-veil.jpg |
| `artworks` / `sovereign-gaze` | Sovereign Gaze | wildlife | yes | 2 | main-west-2 | sovereign-gaze.jpg |
| `artworks` / `monsoon-child` | Monsoon Child | portrait | yes | 3 | west-gallery-1 | monsoon-child.jpg |
| `artworks` / `tears-in-the-rain` | Tears in the Rain | portrait | yes | 4 | west-gallery-2 | tears-in-the-rain.jpg |
| `artworks` / `the-dreamer` | The Dreamer | portrait | no | 5 | main-east-1 | the-dreamer.jpg |
| `artworks` / `behind-the-lens` | Behind the Lens | portrait | no | 6 | main-east-2 | behind-the-lens.jpg |
| `artworks` / `radiant-spirit` | Radiant Spirit | portrait | no | 7 | east-wing-1 | radiant-spirit.jpg |
| `artworks` / `chrome-elegy` | Chrome Elegy | still-life | no | 8 | east-wing-2 | chrome-elegy.jpg |
| `artworks` / `the-curious-mr-bean` | The Curious Mr. Bean | character | no | 9 | entrance-west | the-curious-mr-bean.jpg |
| `artworks` / `sorcerer-supreme` | Sorcerer Supreme | character | no | 10 | sanctuary-apex | sorcerer-supreme.jpg |
| `commission_intake_settings` / `1` | `accepting_requests=false` | — | — | — | — | — |
| `exhibition_settings` / `main` | `is_published=true` | — | — | — | — | — |

The two settings have the same `updated_at` timestamp listed above. The `updated_by` value was not exported, to avoid copying a possible private account identifier into documentation. A proper private target backup must preserve it and every other field, including image variants, before any approved change.

Comparison results: all ten artwork IDs matched repository records; title, artist, year, description, medium, dimensions, primary image path and availability matched for **80/80 field comparisons**. All ten position/rotation pairs matched `MUSEUM_ARTWORKS` in `src/components/exhibition/config/museum.config.ts`. There were no extra artwork columns beyond the 24 known schema fields. This comparison does not certify complete equivalence of every artwork field to every historical seed or production row, and does not make the records disposable.

## Exact empty public tables at the live check

`artwork_views`, `audit_logs`, `commission_events`, `commission_files`, `commission_intake_events`, `commission_refunds`, `commissions`, `notification_jobs`, `owner_login_alerts`, `payment_events`, `payments`, and `quote_templates`: **0 rows each**. Empty tables still contain schema, relationships, privileges, policies, indexes and potentially dependent functions. Their schema state can matter to an application.

## Potential impact of cleanup or full replacement

- A data-clearing operation over the three nonempty tables would affect exactly the ten artwork IDs, intake row `1` and exhibition row `main` above, subject to a fresh pre-execution recheck. It could also trigger audit behavior or affect related application reads; no such operation was run.
- Replacing the target schema can affect all 15 public tables, attached constraints/indexes/sequences/triggers/policies, public RPC wrappers, private implementations, and bucket policy/configuration objects. The archive TOC descriptor comparison is complete, but TOC names do not reveal object definitions or prove target/source body equivalence. Do not issue a generic cascade/drop/reset based on this record inventory.
- Live OpenAPI advertises 16 public RPC paths: accept_commission_quote, accept_commission_quote_with_notice, apply_commission_transition, attach_commission_order, attach_commission_references, commission_business_metrics, commission_unread_counts, ensure_commission_submission_events, is_owner_session_active, mark_commission_owner_read, owner_session_expires_at, record_commission_capture, record_commission_refund, release_commission_deliverables, set_commission_intake_enabled, and set_exhibition_publication. None was invoked. This list omits triggers/private functions and is not a complete DDL dependency inventory.
- The prior SQL snapshot shows three empty buckets and no Auth accounts. Their metadata/policies and Auth provider configuration must still be preserved/reviewed; empty file/user counts do not authorize deleting their configuration.

## Application/deployment connection evidence

| Connection | Finding | Remaining limit |
| --- | --- | --- |
| Local default `.env.local` | Public Supabase URL points away from rehearsal; no rehearsal reference in this file | Process overrides or other workspaces could use rehearsal |
| Local `.env.test.local` | Contains the rehearsal reference and matching dedicated test credentials | This is an actual configuration dependency; preserve and account for it. It does not prove a running app connection |
| Local disposability marker | `.env.test.local` still has `ARTFOLIO_TEST_DISPOSABLE_CONFIRMED=true`; repository source does not reference this marker | Treat as stale configuration only. It conflicts with the owner's current uncertainty and does not authorize overwrite or restore |
| Repository source/deployment files | No hardcoded rehearsal reference found in normal searched source; no local `.vercel` directory or Vercel/cron manifest found | Does not inspect remote Vercel environment variables, archived deployments, other repositories or external schedulers |
| Supabase overview screenshot | No connected GitHub repository | Does not exclude apps using URL/key credentials |
| Database automation snapshot | No `cron.job` or `supabase_functions.hooks`; zero notification jobs | Does not exclude Edge Functions, external cron, webhooks implemented elsewhere or Vault use |
| Supabase Edge Functions | The `artfolio-rehearsal` Edge Functions page displayed the first-function setup screen; no deployed functions were listed | Does not exclude external schedulers or other integrations |
| Vercel environment variables | `artfolio` Settings → Environment Variables shows a single visible `NEXT_PUBLIC_SUPABASE_URL` scoped to All Environments. After the owner revealed it, the value matched Production, not `artfolio-rehearsal` | This is the visible project-level setting; does not rule out settings outside the inspected project |
| Chrome read-only inspection | Read the rehearsal Edge Functions page and Vercel URL setting. No settings or project data were changed | None of the checks proves absence of external applications or schedulers |

No absence-of-dependency claim is made. No rehearsal Edge Functions are listed. Vercel's visible `NEXT_PUBLIC_SUPABASE_URL` entry applies to All Environments and points to Production, not rehearsal. This confirms the inspected Artfolio Vercel project does not use the rehearsal URL through that visible variable. Other apps, external schedulers, or settings outside this project remain possible. An invoked-function probe would not prove absence and may have side effects, so none was attempted.

## Actual checks and next gate

Three record reads and the OpenAPI read succeeded with HTTP 200. Exact HEAD counts succeeded for all 15 tables after correcting two initial projections: `owner_login_alerts` uses `session_id`, and `payment_events` uses `event_id`, so initial `select=id` requests returned HTTP 400. Corrected requests returned HTTP 200 with zero counts. No failed request changed state. A Node warning about importing TypeScript without package module metadata was informational; package configuration was not changed.

M1R remains incomplete. The Production archive was captured and verified locally (encrypted, integrity verified, 803 `pg_restore --list` entries), and the owner supplied matching SHA-256 screenshots for its USB copy. A separate encrypted Rehearsal preservation archive has been captured and verified (488,526 bytes, SHA-256 `be9f5e955db6580b590c919269c8fe6e6b1a4bd3488fed7ed252d561739dd4fd`, 774 `pg_restore --list` entries); the owner supplied the matching hash for `E:\rehearsal-database.afb`, and it has not been restored. The normalized object-descriptor differences are documented below. The raw Production archive includes managed-schema data, so it is not safe to replay wholesale into the existing project. No deployed rehearsal Edge Functions were listed. The inspected Vercel `artfolio` project points to Production through its visible `NEXT_PUBLIC_SUPABASE_URL` setting, scoped to All Environments. Remaining: select a supported restore method and obtain the explicit target-write approval required by the owner. Do not infer approval from the archive inspection.

## Follow-up archive and schema comparison, 31 October 2026

The owner-provided USB hash for `E:\rehearsal-database.afb` matches the Rehearsal capture hash. Local archive inventory also confirms the Production file is 510,206 bytes and the Rehearsal file is 488,526 bytes. The Production local manifest is stale: it says archive listing failed with zero entries, despite the owner's later successful verification-only result of 803 entries. That later result is recorded as the actual archive verification; the stale manifest was not edited.

The owner ran `scripts/inspect-encrypted-backup-objects.ps1` locally. Its screenshot confirms Production (510,206 bytes, SHA-256 `96ab74387cc9eeb65d1488f14af2593bb69755fed86c6b99edba0db8c89b3264`, 803 TOC entries) and Rehearsal (488,526 bytes, SHA-256 `be9f5e955db6580b590c919269c8fe6e6b1a4bd3488fed7ed252d561739dd4fd`, 774 TOC entries) both passed integrity checks. `databaseConnectionsMade=false` and `plaintextDatabaseWritten=false`.

The script's initial raw full-line diff (799/770) overcounted differences because TOC lines contain dump-specific numeric IDs. Normalizing those identifiers yields 30 Production-only object descriptors and one Rehearsal-only descriptor. Production-only entries are:

- `public.artworks_legacy_20260924`, `public.commissions_legacy_20260924`, and `public.users`: each table and table-data entry; three ACL entries; five constraints total (four on those tables and one migration-history primary key); seven policies; three RLS entries; and one Realtime publication membership for `commissions_legacy_20260924`.
- `supabase_migrations` schema, `schema_migrations` table and table data, plus its primary-key constraint.
- `storage.enforce_versioning_status_transition()` and the trigger on `storage.buckets`.

The one Rehearsal-only descriptor is an ACL on `realtime.schema_migrations`. These are TOC names/types, not comparisons of SQL bodies, row values, or live definitions.

Both archives list table-data streams for 18 versus 15 public tables, 27 Auth tables each, two Realtime tables each, eight Storage tables each, and the Vault `secrets` table. TOC entries do not report row counts. The supplied Production snapshot confirms 10 artworks, one commission, zero payments/refunds, one legacy `users` row, and one Auth user. Production row counts/values for `artworks_legacy_20260924`, `commissions_legacy_20260924`, and `vault.secrets` were not extracted. A whole-archive restore could copy the owner Auth account and any Vault data while modifying Supabase-managed objects. Do not replay the raw all-schema archive into this existing Supabase project. Supabase's documented CLI restore separates roles/schema/data and treats customizations in managed `auth`/`storage` schemas separately; Vault's encryption root key also does not transfer through a manual dump. No cleanup or restore was run.

Any Production public-data restore would replace the rehearsal's exact 12 existing records: ten artworks (IDs listed above), `commission_intake_settings` key `1`, and `exhibition_settings` key `main`. It would load Production data for all 18 public tables, including the three legacy tables. The definitions of the 15 shared tables, functions, triggers, indexes, grants, and RLS policies may conflict or be recreated depending on restore flags. A safe target-specific write procedure is not yet established, and the 12 rows' disposability remains unconfirmed.
