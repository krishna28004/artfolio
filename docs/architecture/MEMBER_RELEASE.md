# Artfolio member release and acceptance plan

This replaces the sequencing in ARTFOLIO_MEMBER_PLATFORM_PLAN.md. Each row describes a release requirement. Local implementation alone does not establish hosted readiness.

## Corrections from review

* An identity flag alone cannot certify schema readiness. Deploy additive schema first, exercise it with disposable users, then enable accounts. Retain the schema on rollback. Never silently switch a member order to a bearer link.
* Commission email proof, a Supabase member session and owner MFA have different authority. A browser can retain old tracking cookies after logout. Only unlinked legacy requests can use them. Never claim an order by matching email. An account deletion needs an explicit retention workflow so deleting a user cannot convert a private order into a guest order.
* Opening a profile must not be required to create one. Provision verified identities on confirmation and backfill existing confirmed accounts without changing artist names. Keep customer and public artist profiles separate.
* Support and moderation must precede opening artist conversations. A blocklist alone cannot guarantee safety. Add human review, report and appeal workflows before broad rollout.

## Journeys and checks

1. Public gallery, search, saved works and exhibition stay available without authentication. Profile leads to sign-in, create account, resend and sign-out. Preserve only a bounded artwork reference and a fixed destination during confirmation. Test same-browser and cross-device confirmation, expired links, refresh, two tabs, logout, password recovery and session expiry. Never allow arbitrary return URLs.
2. Commission entry sends guests to profile. Derive customer ID and email on the server. Bind retries to that ID. Member requests open directly from profile and show studio replies, quote terms, revisions and delivery. Reject unrelated identities on every read, download and update. Test with two accounts and a stale cookie. Keep guest links for pre-migration requests. Plan a separate audited opt-in linking flow with fresh proof of both account and request ownership.
3. Use commission events as the single order timeline. Store a per-reader last seen event cursor, advance only after viewing and deduplicate notifications by event and audience. Hide owner notes and internal metadata. Use bounded polling only while visible, back off on failure and retain drafts across retry. Provide a manual refresh and paginate older history.
4. Provide one private support thread per member and one review thread per application. Derive sender and recipient from authenticated context. Only the owner with MFA and a current grant can reply for the studio. Close review writes atomically at withdrawal or decision. Retain read history. Require a unique message ID per retry, bounded text, server moderation and quotas. No attachments initially. Show a human response expectation without pretending anyone is online. FAQ answers can link to the relevant screens. Any future model must have no authority over payments, admission or private data.
5. Application submission grants no artist capabilities. Owner reviews portfolio and discussion, records a reason and approves or declines. Test simultaneous decisions, withdrawal and suspension during upload. Active artists edit private drafts and publish intentionally. Hide suspended work from discovery. Keep owner tools separate from the artist workspace.
6. Keep checkout paused until canonical URLs, job authentication, gateway and webhook secrets are validated. Test stale quotes, amount in paise, currency, order binding, duplicate and delayed callbacks, refunds and reconciliation in sandbox. Never mark paid from a browser redirect. Keep the founder as the only seller until settlement and dispute ownership are designed.
7. Add private synced saves with opt-in device import, follows and chronological updates after moderation, blocking, reporting, account deletion and consent controls. Add public comments only after staffing the report queue. Keep the exhibition curated.

## Deployment sequence

Run migrations on a fresh fixture and a copy of the previous schema. Verify confirmed and unconfirmed identities, profile isolation, privileges and legacy access. Run type, lint, unit, browser and build checks. Verify callback allowlist and email delivery on the test project. Test mobile keyboard, labels, contrast, empty states and offline recovery. Review backups and restore evidence before hosted writes. Deploy compatible readers before enabling intake. Monitor sign-in failures, abandoned requests, support backlog, Redis availability, webhook retries and failed delivery without logging tokens or message bodies. Pause affected writes on failure, retain authenticated reads and reconcile pending orders before resuming.

## Social feature rollout

Apply the ordered migrations through 20261214050000 in an isolated project. Validate the profile trigger and existing grants before enabling members. Enable artist profiles and ARTFOLIO_FOLLOWING_ENABLED for the following feed, account likes and private collection. Confirm a signed-out visitor can still use device saves. Two verified members and an active public artist should exercise follows, pagination, profile hiding, suspension, restoration and unfollow. Historical artwork falls back to creation time. New publications receive their own publication timestamp. The feed includes older work from followed artists.

The follow list, saved collection and individual like identities stay private. Only aggregate like totals appear to members. Device saves copy only on a deliberate import and remain on the device. Repeating an import skips duplicates.

Enable ARTFOLIO_ARTIST_MODERATION_ENABLED and ARTFOLIO_COMMENTS_ENABLED only after assigning a reviewer and confirming the owner grant and MFA. Approved text is public under a generic member label. A report hides the comment pending a new decision. Check reports daily. Comments are plain text with no attachments, replies or automatic publication. Disable the comments flag to pause the application UI and API. Public database reads of previously approved comments require separate database controls if an emergency takedown is needed.

Run npm test, npm run build and node tests/member-release-smoke.mjs with the same feature flags for local checks. The smoke test uses offline provider settings and checks logged-out redirects, public route responses and write protection. It cannot verify hosted credentials or actual email delivery.

## Activity and restored M2 test project

The activity page combines followed-artist publications, account-linked commission updates and private studio replies. Read receipts are private and idempotent. Source visibility is checked again when reading or marking an item. This is an in-app activity list; email and push delivery are separate.

The restored artfolio-m2-test project is healthy but its SQL catalog contains only the six M2/owner-control tables. The artwork, artist and social migrations are absent. The hosted baseline check found zero Auth users, admission records, grants, access events and Storage buckets. No production or hosted schema changes were made during this check.

Generate the rollback-only rehearsal with `node supabase/verification/build-m2-social-rehearsal.mjs`, then verify locally with `node supabase/verification/verify-m2-social-rollback.mjs`. The output is `.tmp/m2-social-rollback.sql`. Run the complete file in the SQL editor of **artfolio-m2-test** only. It checks the baseline, runs inside one transaction, verifies RLS and RPC presence, and rolls back. The final result should show `rollback complete`, `baseline_restored=true`, and `members_retained=true`. A hosted commit requires a separately reviewed installation package and postflight tests. Do not enable feature flags until then.
