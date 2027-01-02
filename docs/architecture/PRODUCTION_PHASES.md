# Artfolio production plan

**13 December review.** See the [engineering log](ARTFOLIO_ENGINEERING_PROGRESS.md) for the 330 passing tests, local database and exhibition checks, and remaining risks. Work across phases 1–6 is partially implemented. Phase 0 recovery and phase 7 launch remain open. Verify the isolated application baseline first. Keep hosted publishing, takedown, cross-device collections, consent-based follows and payment verification on the remaining checklist.

12 December 2026. The product is a free public gallery with a member account that can become an approved artist account. Artists control their identity and work. The owner handles admission, placement and moderation. Paid checkout and later subscriptions are independent decisions.

| Phase | Scope from the December audit | Exit evidence |
| --- | --- | --- |
| 0. Release and recovery | B1–4, C11–15. Protect local artifacts, pin test dependencies, reconcile the deployed revision, migration ledger and feature flags. Verify backups including file bytes, roles and account recovery in an isolated project. | Clean install, lint, types, unit tests, database rehearsal and production build. Before live data changes require dated restore, rollback, and exact founder mapping evidence. |
| 1. Collection | A1–2, A10–12, C3–4. Preserve source metadata, current public visibility and outage recovery. Search by title, artist and medium. Build accessible collection navigation and stable profile links. | Publish, hide, rename and recover during a provider outage. Check unknown metadata, search, mobile layout, large collections and sitemap. |
| 2. Customer journey | A3–9, B11, C12. Align file limits, expiry and inquiry-only behavior. Make commission destination explicit. Reconcile jobs and attachments. | Test disabled checkout, quote expiry, retries, delivery failures, customer history, provider sandbox reconciliation and hosted uploads. |
| 3. Exhibition | C7–10. One curation source for both views. Light mode, smaller downloads, stable movement, natural visitors, independent asset fallback and accessible entry. | Confirm matching selection, no optional downloads in light mode, keyboard and touch movement, slow network recovery and representative device budgets. |
| 4. Artist control | B7–10, B13–15, C1–3. Gate Studio by verified access, preserve edits, manage published work and privacy, recover member access, and attribute every action. | Two artists and a member exercise create, media replacement, publish, edit, withdraw, concurrent saves and account recovery. No cross-account changes. |
| 5. Moderation | B5–6, B12–13, C6. Separate moderation from privacy. Add artwork cases, appeals, removal of public derivatives, review history, retention policy and owner search. | A moderation hold survives artist edits. Takedown removes access across public surfaces within a documented time. Verify reinstatement and notices. |
| 6. Engagement | C4–6. Artist directory, cross-device collections with guest merge, opt-in follows, notifications and artist reach metrics. | Test discovery without login, account switching, consent, unsubscribe, deletion and return visits. No billing prerequisite. |
| 7. Launch | Repeat all release checks on Preview. Test accessibility, mobile, outages and recovery. Verify scheduled jobs and alerts. Invite a small free cohort before opening registration widely. | Record the exact revision, configuration, rollback owner, remaining risks and cohort outcomes. Do not infer live readiness from a build. |

## Plan review

- Keep recovery and launch gates independent of safe local improvements. Never replay historical migrations against live data. Rehearse forward changes on a disposable baseline first.
- Prioritize the existing customer's catalog and inquiry path before adding network-heavy social features. Move the exhibition ahead of the social rollout so visitors on slow devices can participate.
- Use the existing serif titles, charcoal background, restrained gold rules and art-led layouts. Require useful empty, loading and failure states, visible focus and keyboard access. Avoid decorative dashboards and invented counts.
- After each group, review the diff, run focused behavioral checks, fix failures and rerun. Record actual results, untested external dependencies and new risks in the engineering progress log.
