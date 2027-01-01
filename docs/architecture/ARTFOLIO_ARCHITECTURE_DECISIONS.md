# Artfolio architecture decisions

M1R decision, 31 October 2026: treat the successful limited public-schema restore in `artfolio-rehearsal` as evidence for application public-table recovery only. It does not authorize a Production migration, establish complete Supabase Auth/Storage/Vault/role recovery, or supersede the per-milestone approval protocol. Begin M2 only after explicit owner approval, and keep its Production SQL gate closed until the residual recovery risk is addressed or the owner explicitly revises that gate.

Status: proposed decisions from Milestone 0, 30 October 2026. They guide planning; production changes require their own reviewed milestone and any applicable owner approval.

| ID | Decision | Reason and tradeoff | Status |
| --- | --- | --- | --- |
| AD-01 | One Supabase Auth identity per person; a member may also have artist access. | Avoid duplicate login/account ownership. Existing guest commission email verification remains for compatibility until deliberately integrated. | Proposed |
| AD-02 | Model member as authenticated baseline, artist access as an explicit active/suspended/revoked capability, and platform authority separately. | Simpler and safer than a mutable `role` enum in a client-editable profile. Moderator is deferred. | Proposed |
| AD-03 | Bind Super Admin to a verified immutable Auth user ID, preserving MFA and active-session checks. | Email alone can change; owner lockout must be prevented with a reviewed recovery path. Actual hosted founder ID is not recorded here. | Pending hosted inventory and owner approval |
| AD-04 | Extend the existing `artworks` table with an owner reference; preserve text IDs and current display fields during migration. | Avoid rewriting catalog, exhibition, saved IDs, metadata, and commission references. | Proposed; migration pending inventory |
| AD-05 | Artists use scoped APIs and database RLS. Current `/api/admin` service-role routes remain owner-only. | Service role bypasses RLS and cannot safely become the general artist API. | Proposed |
| AD-06 | Draft originals are private; published work uses public derivatives. | Row publication status alone does not secure public or external media URLs. | Proposed; hosted Storage inventory pending |
| AD-07 | Artist approval grants creator access, not approval per artwork. Reporting, takedown, and suspension precede self-publication. | Artist autonomy without making the founder a content bottleneck. | Proposed; policy details pending owner approval |
| AD-08 | Keep the virtual exhibition as an editorial selection separate from the general feed. | Existing room slots and performance assumptions do not scale to every upload. | Proposed |
| AD-09 | Keep current guest commission tracking and financial history; add artist routing only after ownership is stable. | Financial state machine is high risk and documented as release-gated. | Proposed |
| AD-10 | Make free artist access the default; defer billing tables and restrictions. | Current product has not established paid creator value. A future entitlement boundary can be introduced when needed. | Proposed |
| AD-11 | Do not treat WallFit as implemented until a current module is located or built. | Only historical documentation mentions it; repository source search found no current route/component. | Verified source limitation |
| AD-12 | Reconcile hosted schema and migration ledger before any new production SQL. | Prior SQL Editor application did not register versions; the legacy `users` table must be inspected before adding a profile table. | Mandatory gate |

## Open decisions and recommended defaults

- **Application policy:** one pending application per member; preserve rejected decisions and allow reapplication after a stated interval. Founder must confirm interval and evidence requirements.
- **Public artist slug:** reserve immutable slugs, support redirects on later display-name changes, and reserve the founder slug after identity verification. Founder must approve naming policy.
- **Suspension:** immediately block creator writes and new commissions; preserve evidence and ownership. Public profile/artwork visibility should follow a documented reason-based policy. Founder must approve.
- **Copyright/takedown:** require applicant attestation of rights; provide reporting, review, and appeal. Founder must approve policy text and enforcement standards.
- **Legacy `public.users`:** M1 snapshot confirms one row, exactly `id`, `created_at`, and `name`, no Auth FK, no matching Auth ID, and no public constraint/trigger linking it to member identity. Preserve it as restricted legacy data. Propose a separate Auth-keyed member profile in M2; no automatic conversion or privilege grant. Dependency discovery is limited to the exported public metadata and source references; external consumers and Auth-schema triggers were not inventoried.
- **Admin machine credential:** inventory current use before narrowing or rotating. It is presently a privileged bypass and cannot be changed casually.

## M1 completion decisions

- Owner confirmed the sole Auth account is the current owner Studio account; immutable UUID verification remains mandatory before privileged provisioning.
- Continue the small pilot on Supabase Free while monitoring database, file-storage and egress usage. Do not require a paid upgrade merely to implement member identity. Free lacks automatic project backups, so a supported manual capture and disposable restore rehearsal is the recommended prerequisite for risky schema execution.
- Current production flag observations supersede older documentation: commissions true, payments absent. At screenshot commit `f91ae19`, payments require exact `true`; actual commission acceptance also depends on the DB intake setting. Do not change flags in M1.
- Owner prohibits production migrations and destructive database operations. A proposed M1R recovery milestone must be approved separately; do not treat baseline completion as permission to restore, provision roles, or deploy.

## Critical self-review record

The initial broad roadmap risked overengineering roles, duplicating account tables, building social interaction before moderation, and treating archived WallFit notes as proof of a working feature. The revised plan defers those additions, preserves the founder catalog and financial state machine, and makes hosted inventory and A/B isolation explicit gates. Remaining uncertainty is hosted state, not repository structure.
