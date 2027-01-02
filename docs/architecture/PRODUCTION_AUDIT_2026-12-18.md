# Artfolio production audit · 18 December 2026

**Decision — hold the multi-artist launch and paid checkout.** Continue isolated testing. Nothing in this review establishes a live incident or calls for taking the existing gallery offline.

Scope is the working tree on codex/supabase-security-rehearsal, base 886b8de, including untracked files. This is a source and regression review, not a live deployment assessment. npm test passed 330/330 in 79 suites with no skips on 18 December. Earlier evidence includes a local build, nine database verification groups and fixture-based exhibition browser runs. No fresh hosted requests, real payments, destructive tests or new device sessions in this audit. Current production settings, install reproducibility, real traffic latency and external scheduler configuration remain unverified.

Read each entry as evidence → impact → acceptance test. Blockers apply to the named release. High denotes risk to money, access, data or core completion. Medium denotes usability, scaling or operations. Risks describe possible outcomes, not observed customer losses.

## Release blockers

1. **Release contents.** git ls-files for src/app/studio, src/app/artists, public/models and docs/architecture returned no tracked entries. Local tests use files missing from the committed snapshot. Prepare a reviewed release branch, exclude private environment files, backups and artifacts, verify asset licenses, then install, typecheck, build and run all suites from a clean clone of that exact commit. No .github/workflows directory was present. Verify external CI or add equivalent branch checks.
2. **Recovery.** [M1R recovery report](ARTFOLIO_M1R_RECOVERY_REPORT.md) and engineering log record a successful public restore covering 18 tables. Auth recovery, storage bytes and roles remain unproven. Restore separately in isolation, verify sign-in, ownership, private file access and checksums, time recovery and record rollback ownership.
3. **Database rollout.** The 7 November preflight recorded admission tables but missing core application tables in the isolated test project. This result is historical. Compare the live test schema and migration ledger read-only, resolve drift and historical hidden profile decisions, then rehearse forward migrations on a disposable baseline. Never infer missing tables from an HTTP failure alone.
4. **Independent artist release.** Admission was tested separately. Run two artists, one ordinary member and one owner through real confirmation, application, approval, suspension, upload, publication, stale saves, cross-account isolation, hold and release. Verify all public surfaces after every visibility change. Preserve the separate artist switch until this passes.
5. **Takedown and privacy.** The moderation hold protects the profile. Hiding database rows alone leaves previously distributed public media URLs outside that control. Inspect src/app/api/artist/artworks/[id]/publish and the moderation migration. Specify a removal deadline, remove derivatives, invalidate caches and verify old URLs and thumbnails anonymously. Hold release must leave the profile private.
6. **Paid release.** Local order tests cannot prove provider settlement. Keep inquiry-only mode until sandbox evidence covers failed and interrupted checkout, duplicate and late events, paid-after-expiry reconciliation, refunds, correct amount and currency, and exactly one final receipt per order. Verify both checkout entry points when disabled.

## Customer interface and accessibility

| Priority | Section and evidence | Impact and required check |
|---|---|---|
| Medium | Home, src/app/globals.css around 142. Mobile feature labels are 9px inside 44px controls. | The target is usable but the caption is hard to scan. Keep the charcoal, serif and gold styling, enlarge labels and test wrapping at 320px and 200% zoom. |
| Medium | Collection, CollectionBrowser.tsx and artwork-service.ts. Showing 24 at a time only slices the downloaded array. Search and visible count live in component state. | Large catalogs can truncate upstream or force unnecessary transfers. Test beyond the provider row limit, search the final record and restore filters and scroll after visiting details. Use stable server pagination and URL state. |
| Medium | Artwork detail and attribution. The publication migration copies the artist name at publish time. | Define whether a subsequent rename should update existing credits. Test rename, slug change, shared links and search with one artist and multiple works. Distinguish a historical credit from a current profile. |
| High | Saved, use-favorites.ts. After a failed setItem, the change event calls readFavorites again. If reads work but writes fail it reloads stale data. | A heart can immediately revert. Simulate quota exhaustion with readable storage, keep the selection in memory and explain temporary persistence. |
| Medium | Saved, src/app/saved/page.tsx fetches the full catalog even for zero favorites. The storage key is browser-local. | Empty lists depend on a network response and people sharing a device share selections. Skip empty requests, fetch only visible saved IDs, distinguish unavailable works, label device scope and test account switching before adding sync. |
| Medium | Artist directory, artists/page.tsx searches display_name only. Sitemap includes the directory but no individual profile routes. | An artist may be hard to find by handle. Support slug search, paginate indexable public URLs and remove hidden entries. Verify punctuation, accents and empty results. |
| Medium | Learning.tsx offers two video links while describing tutorials as in production. | Separate available lessons from upcoming material. Verify mobile playback, captions, thumbnail fallback and clear external-link labels. |
| Medium | Loading and errors. Only artists has a nested error.tsx. Studio, application and tracking depend on inline handling and root fallback for uncaught failures. | Test slow loads, expired sessions, offline retry and back navigation with unsaved text. Keep entered content where safe and return focus to actionable feedback. |
| Medium | Exhibit. Prior fixture renders show better clothing and orientation. Visitors still use fixed poses with idle motion. Combined optional assets are about 7.7 MB. | Measure time to first artwork and frame times on a low-end Android and iPhone. Verify slow network, denied WebGL, reduced motion and keyboard-only 2D parity. Preserve the light path without model downloads. Check side poses and wall clipping before adding props. |
| Medium | Accessibility evidence gap. The existing skip link and movement tests cover only part of the journey. | Verify visible focus, dialog focus return, live errors, text contrast, screen-reader names, touch controls and no horizontal overflow at 320, 390, 768 and 1440px. Record actual failures separately. |
| Medium | Discovery, robots.ts explicitly allows Saved and sitemap.ts falls back to artfolio.luxury when the site URL is absent. | Check the deployed canonical domain, exclude personal pages from indexing and ensure tracking and checkout pages have appropriate response metadata. Robots rules alone cannot protect private content. |

## Application, operations and data

| Priority | Evidence | Impact and required check |
|---|---|---|
| High | cron/cleanup-expired/route.ts selects by expires_at then updates by ID and status only. | An extension between requests could still expire an eligible-status order. Recheck expiry at mutation time. Force an extension between selection and update and require zero changes. |
| High | cron/cleanup-staging/route.ts lines 12–23 removes the object before conditionally deleting the row. The SQL attachment function requires age below 24h, while the job uses the application clock. | Overlap is narrow but possible with a transaction crossing the cutoff or clock skew. Claim stale rows in the database first, exclude claimed files from attachment and retry failed deletes. Verify exactly one winner. Count actual rows removed, including partial failures. |
| High | commission/server/notifications.ts returns a string for pending if Resend is missing. cron/notification-jobs returns success for that result. | A scheduler can stay green while mail stalls. Return an explicit unhealthy state, separate batch counts from total backlog and alert on oldest pending age. Test configuration loss and recovery. |
| High | Expiry audit insert awaits a Supabase result without inspecting its error field. | A resolved error can leave a state change without history. Use a transactional record or durable retry and simulate an insert error. Verify one audit entry per change. |
| High | src/features/members/server/gates.ts derives publishing from media and drafts without requiring profiles or moderation. | Invalid flag combinations can expose actions users cannot complete. Define supported combinations, validate before release and test UI, API and database decisions together. |
| High | Artist artworks GET lists drafts only. The nested routes cover media and publishing. | Artists lack a complete self-service published inventory and withdrawal path. Add a published tab, confirmation, version checks, removal and recovery. Verify ownership and curator boundaries. |
| High | External media copy is separate from transactional database publication. | A lost response can leave an orphan or an uncertain commit. Reconcile by operation ID before cleanup. Test failed copy, committed timeout and repeated publish without losing the active image. |
| High | Admin artist-access limits to 100 newest grants, reports and holds to 100, applications to 50. | Older grants can become unreachable and queue totals misleading. Add stable cursor navigation, search and totals. Verify access to item 101 and action on item 51. |
| High | Owner reports concern profiles. Artwork-specific complaints and appeals lack an end-to-end workflow. | Provide work-level reporting, decision evidence, appeal, private notices and retention rules. Test removal of a single work without disabling the whole artist. |
| Medium | Commission history reads the latest 200. There is no earlier-page cursor in that response. | Earlier agreements may disappear from view. Test 201 messages and identical timestamps with stable ID ordering and load-older navigation. |
| Medium | Temporary 4 MB file cap across commission and artist paths. | Verify hosted multipart overhead, mobile photo errors, retry and preview preservation. Move larger transfers to scoped storage uploads with validation before attachment. |
| Medium | Account lifecycle. Confirmation resend exists. Decision delivery, account deletion and consent-based follows remain unverified as complete flows. | Test expired links, confirmation on another device, revocation, decision notices, unsubscribe and deletion across private storage and public pages. Defer follows until consent handling works. |
| High | Three cron routes exist. The repository alone cannot establish schedule, alerts or recovery. | Record last successful run, age of oldest work, retry count, partial failures and escalation owner. Trigger a missed-run drill without production writes. |
| Medium | package.json test script enumerates files and excludes browser scripts and independent database verification. | A green unit run can miss a new file or a broken workflow. Require test discovery or a manifest check, browser fixtures, database migration checks and a clean install in release CI. |

## Changes since 12 December

Retain the metadata correction, request-time collection loading, payment visibility checks, quote timer, latest-message ordering, unified exhibition selection, lighter visitor models, directory, batch preview signing, confirmation resend, revision checks and persistent moderation holds. The earlier report describes an older snapshot. These local improvements still need deployment evidence.

## Order of work

1. Freeze a reproducible release candidate. Reconcile the isolated database and prove recovery.
2. Fix expiry, file cleanup, email health, audit durability and Saved persistence. Add failure tests before changing behavior.
3. Complete artist withdrawal, takedown and owner navigation. Rehearse all roles and review access logs without retaining private payloads.
4. Run mobile, accessibility, outage and payment checks. Release the free cohort first. Keep payment enablement separate.

