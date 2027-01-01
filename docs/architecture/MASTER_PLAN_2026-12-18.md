# Artfolio master plan · 18 December 2026

[Audit](PRODUCTION_AUDIT_2026-12-18.md) · [Earlier roadmap](PRODUCTION_PHASES.md)

## Research and decisions

[Artquest and UAL](https://artquest.org.uk/research/applied/applied-insights/who-gets-to-be-an-artist/) report that 69% of surveyed artists cited income as a barrier. This UK evidence is directional. Validate with five independent artists in the target market and three buyers before prioritising subscriptions. Observe uploading a phone photograph, explaining ownership, finding a commission destination, withdrawing work and recovering from a failed connection. Record completion, time, confusion and abandoned steps with consent.

[Behance](https://help.behance.net/hc/en-us/articles/204483504-Guide-Unpublish-Or-Delete-A-Project) separates unpublishing from deletion. Preserve drafts and separate visibility from moderation. [ArtStation](https://help.artstation.com/en/articles/16155183-organizing-my-projects-into-albums) supports artist-controlled albums. Prioritize reliable editing before custom sequencing. Keep attribution and enquiry destination visible at decision time.

[Pinterest exhibition guide](https://guide.pinterest.com/design/display-ideas-for-exhibition/) and [minimal portfolios](https://www.pinterest.com/ideas/minimalist-graphic-design-portfolio/894890740753/) inform spacing, readable labels and light. Use the existing charcoal, warm paper, serif titles and gold hairlines. Keep artwork uncropped, body copy direct and metadata secondary. Leave visual rest between works. Add seating only outside camera paths. Never import others' art or layouts.

## Delivery sequence and acceptance

| Stage | Product work | Proof required |
| --- | --- | --- |
| 0 · Reproducibility | Inventory tracked assets and private exclusions. Compare isolated migration ledger. Document rollback owner and restore Auth, object bytes and roles separately. | Clean clone install, build, local and hosted rehearsal, checksum and restore timing. Blocks deployment only. |
| 1 · Trust | Preserve Saved during storage failures, skip empty requests, improve mobile labels. Recheck expiry on update, surface notification misconfiguration and audit errors. | Simulated quota failure, offline empty state, two clients, renewed quote and failed mail configuration. |
| 2 · Customer operations | Claim stale references in the database before deletion, durable retry and audit, history cursor, backlog alerts and mobile upload recovery. | Force concurrent attachment, deletion failure, 201 messages, failed provider and worker restart. Keep 4 MB cap through hosted verification. |
| 3 · Artist ownership | Explicit grant checks, published inventory, edit, withdraw to draft, optional deletion, private originals, derivative cleanup and report appeals. | Two artists plus member and owner exercise stale edits, ownership, suspension, direct URL withdrawal and reinstatement. |
| 4 · Discovery | Server pagination, persistent search, handle lookup, stable links, artist sitemap, accessible learning and empty states. | Find last item above provider limit, navigate back without loss, screen reader and keyboard walkthrough. |
| 5 · Exhibition | Match both views, tune idle poses and lighting, lazy models, slow GPU fallback and focus restoration. | Real phones on throttled connections. No model requests in light mode. Target sustained 30 fps during a one-minute walkthrough, report stalls separately. |
| 6 · Engagement | Separate device saves from opt-in member sync. Consent-based follows, decision alerts, unsubscribe, export and account deletion. | Test shared devices, merge conflicts, consent withdrawal and retention. |
| 7 · Release | Sandbox payments, refund reconciliation and job alarms. Small free cohort first. Enable payments independently. | Duplicate and delayed events, expiry, one receipt, failed payout review. Roll back on data loss, unauthorized exposure or incorrect settlement. |

## Review and iteration

Keep Next.js and Supabase for this cycle. [Supabase storage](https://supabase.com/docs/guides/storage/serving/downloads) supports private media with signed access. Plan expiry and cache removal independently. No feature flag may imply that a migration has run. Run independent UI fixes while hosted work remains gated. Avoid checkout expansion before artist routing and settlement tests.

For each failure reproduce, add regression, patch, rerun focused tests, lint, typecheck and run the complete suite. Compare widths 320, 390, 768 and 1440 plus 200% zoom, keyboard and reduced motion. Apply [WCAG 2.2 AA](https://www.w3.org/TR/wcag/) with a project target of 44px touch controls. Evaluate [Web Vitals](https://web.dev/articles/defining-core-web-vitals-thresholds/) at mobile and desktop p75 separately, LCP ≤2.5s, INP ≤200ms, CLS ≤0.1. Record release revision, test date, evidence and residual risk. Field targets require real traffic.

## 18 December implementation record

Stage 1 local checks. All three new regressions failed before the fixes. 333 tests passed after the changes. The subsequent Saved recovery reset was included in the successful local production build with loopback settings. Chrome validated desktop, tablet, 320px, 390px and landscape layouts, Tab and Shift+Tab, reduced motion, commission navigation and persisted hearts. A separate catalog fixture verified empty, failure and retry behavior. Timing checks now wait for image decode and unobstructed controls. Rebuild with deployment configuration before release.

Open risks include durable audit replay, stale file claims, multi-tab conflict resolution after storage failure, hosted role verification and physical-device performance. Review Next middleware migration, browser data freshness and metadataBase before release. No hosted writes.
