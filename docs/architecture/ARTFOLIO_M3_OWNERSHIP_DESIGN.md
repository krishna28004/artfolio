# M3 artwork ownership — staged design

Status: ownership, founder backfill, and private draft metadata are implemented locally. The database paths passed an isolated PostgreSQL rehearsal with synthetic Auth users. Hosted Supabase and browser verification remain pending.

## Read-only Production catalog check (6 November 2026)

A GET to the pinned Production project `wrwnaxwncusfmrbshcpm` through its existing anonymous catalog returned exactly ten **visible** artworks. Every returned row is `published` and has a museum wall slot. A separate read-only SQL Editor query confirmed exactly ten total rows on 6 November 2026, all published, and zero `commissions.reference_artwork_id` links to those rows. The Production Auth dashboard showed one account matching the owner's confirmed email. Its UUID was verified privately for future backfill preparation and is deliberately not committed to this repository.

| Artwork ID | Current wall slot |
| --- | --- |
| `behind-the-lens` | `main-east-2` |
| `chrome-elegy` | `east-wing-2` |
| `luminous-veil` | `main-west-1` |
| `monsoon-child` | `west-gallery-1` |
| `radiant-spirit` | `east-wing-1` |
| `sorcerer-supreme` | `sanctuary-apex` |
| `sovereign-gaze` | `main-west-2` |
| `tears-in-the-rain` | `west-gallery-2` |
| `the-curious-mr-bean` | `entrance-west` |
| `the-dreamer` | `main-east-1` |

Use this set as a proposed backfill allowlist, with a fresh count and Auth identity recheck immediately before any execution. Do not infer the UUID from the legacy `users` row or from display text.

## Existing contract to preserve

- `artworks.id` is a text primary key used by `/artwork/[id]`, public catalog reads, `commissions.reference_artwork_id`, `artwork_views.artwork_id`, and exhibition placement. Ownership work must not change these IDs.
- `artworks.artist` is display text and cannot authorize writes. The current owner artwork API uses a service-role client; it must remain separate from artist-scoped Studio APIs.
- Publication (`draft`, `published`, `archived`), sale state, featured placement, image URLs, and wall identifiers already have independent meanings. Owner backfill must not change them.
- The read-only Production inventory on 6 November 2026 confirmed ten artworks and one owner-confirmed Auth account. The legacy `users` row does not match that Auth ID and remains unrelated. No owner mapping has been written to the database.

## Staged schema and access sequence

1. Reconcile the actual Production `artworks` columns, constraints, indexes, RLS policies and dependent views/functions with the repository type. Capture all ten artwork IDs and the exact Auth UUID with a read-only query. No backfill may infer ownership from the `artist` display string or the legacy `users` table.
2. Draft an additive, forward-only migration for nullable `artworks.owner_user_id uuid` referencing `auth.users(id)` with restrictive deletion and an owner index. Preserve the existing primary key and every existing foreign key. Do not make the column required until all existing rows are mapped and checked.
3. Backfill only the reviewed founder artwork IDs to the verified founder Auth UUID in a guarded transaction. Assert the expected row count and exact ID set before commit. Keep a separate rollback plan that restores ownership values without deleting artwork or dependent records.
4. Add artist-scoped reads and writes under Auth and RLS. A normal artist may modify only rows with `owner_user_id = auth.uid()` and active artist access. Owner administration remains a separate privileged capability. Artists never receive broad access to `/api/admin/artworks` or a service-role client.
5. Introduce a separate artist Studio endpoint and flag. Require active access for create/edit/publish; derive owner ID from the verified session, never from request JSON. Keep featured placement and exhibition assignment under platform control. Keep the artist flag closed until moderation/reporting and storage rules are ready.
6. After hosted isolation and dependent-reference checks, enforce non-null ownership for every retained artwork. Do not drop or rename `artworks.artist` until public display and historical references have a reviewed replacement.

Stage 1 adds the nullable Auth reference and index in `supabase/migrations/20261106000000_artwork_owner_reference.sql`. It checks that artwork RLS is enabled and rejects unexpected client privileges, including column write grants. The separate `supabase/verification/artwork-founder-backfill.sql` checks the confirmed Auth UUID/email and exact locked artwork ID set. A completed backfill can be retried safely. Conflicting or partial ownership fails closed. Existing catalog queries still use explicit public columns.

## Behavior and policy boundaries

- Admission approval enables artist self-publication under platform policy; it does not transfer ownership of founder works.
- Suspension blocks further artist writes. Whether previously published work remains visible during suspension is a founder policy decision that must be resolved before enabling artist publication.
- Public discovery reads only published work. Curated exhibition slots remain platform controlled, so a new artist artwork does not automatically enter the existing 3D exhibition.
- File bytes and storage objects require their own owner-scoped path and policy design before artist uploads. A database owner column alone does not protect existing public image URLs.
- Monetization remains free and outside M3. Ownership must be stable enough for later entitlements without embedding billing fields into `artworks`.

## RLS and API contract to implement

The read-only Production query confirmed two artwork SELECT policies, both limited to published rows. Stage 2 keeps that anonymous behavior and adds a separate restrictive policy for signed-in users. Active artists can read and edit their own drafts while the private database switch is on. A suspended artist loses access to these draft actions. Archived works and publication controls are outside this draft API.

`/api/artist/artworks` lists, creates, and edits drafts through the caller's Auth session. `/studio` provides the artist draft screen and appears from the application page for active artists. The API requires `ARTFOLIO_MEMBERS_ENABLED=true` and `ARTFOLIO_ARTIST_DRAFTS_ENABLED=true`. Database access also requires `artfolio_private.artist_draft_settings.enabled`, which starts false. The database derives ownership and display name, validates editable fields, and protects publication, ownership, media, sale, featured and exhibition fields. Artist actions are attributed in the audit log. The existing `/api/admin/artworks` remains the platform owner's route. An owned artwork with a blank image cannot enter the published catalog.

Before activating the artist publication flag, test access as anon, unapproved member, active Artist A, active Artist B, suspended Artist A, and Super Admin. Include direct PostgREST attempts to change `owner_user_id` and curated fields, plus the existing catalog query to ensure drafts never appear publicly. The storage/upload path and moderation/reporting flow must pass their own checks before real artists can publish.

## Acceptance and rollout gates

- Two isolated artists cannot read or modify each other's drafts or ownership. A suspended artist cannot publish or edit. An unapproved member cannot create artwork.
- Existing founder artwork URLs, publication state, commission artwork references, view counts, and exhibition placements remain intact after the backfill rehearsal.
- Public results exclude draft and archived work; owner-only featured and exhibition controls remain protected.
- Production migration requires verified full-project backup and disposable restore evidence, a fresh exact founder Auth mapping check, reviewed baseline SQL, and a reversible staged rollout. Recovery evidence and rollout gates are not yet met.

Rehearse database policy with `node supabase/verification/validate-artwork-ownership.mjs` using the optional PGlite runtime. Six groups pass against synthetic Auth and Storage schemas. TypeScript and focused lint pass for the application/API changes. Hosted verification must cover the real Auth session, PostgREST API and Studio screen before enabling drafts.

## Artist profile and report foundation (local, 7 November 2026)

`20261107000000_artist_profiles_and_reports.sql` adds an Auth-keyed profile with a unique public slug, display name, biography, HTTPS website, Instagram handle and private/public choice. It adds a rate-limited member report path and a private owner queue. The report decision RPC requires the service role plus an active immutable Super Admin grant; `profile_hidden` and the report/audit update happen atomically. Anonymous profile reads require public status and active artist access. Published artwork is returned through `get_artist_published_artworks`, which filters by owner and publication state without exposing `owner_user_id`. Suspension hides the profile and its work immediately. Both application flags and the private database switch start disabled. The following local migration adds private/public artwork buckets, owner-keyed media metadata, server-only upload authorization and a publication guard; it creates processed WebP derivatives and verifies that a published URL points to the recorded public object. Existing bucket configurations are preserved and incompatible buckets make the migration abort.

The local Studio lets an active approved artist edit a text profile, save drafts, upload a private image and explicitly publish the processed derivative when the relevant switches are enabled. The profile moderation queue can dismiss a report or hide a profile. This is still a local implementation: the migration has only been exercised in the isolated PGlite fixture and has not been applied to a hosted test project. Current limitations: a hidden/suspended profile is removed from the database catalog, but a public image object can still be fetched by a previously known direct URL; reports cover profiles rather than individual artworks; no profile image or appeal/reinstatement workflow exists. Keep all switches closed until hosted Storage/Auth checks and a takedown strategy pass. Production remains closed until the recovery gate and hosted rehearsal pass.
