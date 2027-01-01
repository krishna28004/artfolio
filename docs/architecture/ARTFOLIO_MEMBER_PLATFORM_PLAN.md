# Member platform implementation plan

See [the reviewed release sequence and acceptance criteria](./MEMBER_RELEASE.md) before starting any rollout.

## Product direction
Visitors browse the gallery and exhibition freely. Verified members manage a private account, request commissions and follow their own requests. Approved artists publish a public studio and their work. The owner reviews applications and handles support and commission decisions in the owner portal.

## Phase 1 — Account foundation
Use Supabase Auth for a single verified identity. The member profile stores a display name and one of five art stickers. The profile supports sign in, sign out and editing. When member access is enabled, commission intake uses the verified session and links new requests to the immutable user ID. The profile lists account-linked commissions. Existing private links remain valid.

Before release, apply the reviewed profile migration to an isolated test project, verify RLS and cross-account denial, test confirmation and session expiry, then review the hosted schema and backup before any production migration. Configure the Supabase redirect allowlist for the member callback. Enable the member flag only after validation.

## Phase 2 — Commission conversations
Use the existing commission event history and owner reply tools. Add unread counts, polling with backoff, and a clear timeline for requests, quotes, payment and delivery. Restrict every read and write to the owning member or authorized owner. Preserve legacy token access during migration. Add retry-safe message IDs and moderation before storing messages.

## Phase 3 — Artist admission
Use the existing application queue and approval capability. Add an application conversation tied to the applicant and owner, with review status and audit history. Approval enables the private artist workspace, then an explicit publish action exposes the public profile and artwork. Keep drafts private and allow suspension and reporting.

## Phase 4 — Support and safety
Add a support ticket inbox with ownership checks, status, notifications and escalation. Start with a clearly labeled help assistant using curated FAQs. Later connect a model through a server-side provider adapter. Validate message length, rate limits and multilingual abuse signals including English and Indian languages. Block flagged messages before sending, offer a neutral rewrite prompt and allow human review for false positives. Test transliterated language and benign artistic terms. Avoid promising perfect detection.

## Phase 5 — Payments and operations
Keep checkout gated until the Razorpay configuration, signed webhooks, idempotency, reconciliation, refund and delivery tests pass in the test environment. Show quote scope, price and terms before acceptance. Multi-artist payouts require separate settlement and dispute design. Monitor delivery failures and queue age without logging private messages or credentials.

## Release checks
Run type checking, automated tests, production build and browser journeys for new and returning members, expired sessions, cross-account access, artist approval, commission replies and payment retries. Verify accessibility and mobile layouts. Review migrations and rollback with an isolated restore before production rollout. Keep feature flags off until their dependencies are verified.
