# SubSafe MVP
## Homepage and navigation alignment
- [x] Match the homepage to the workspace green accents, shared buttons, cards, fonts, and background.
- [x] Link the workspace logo and a new first Home navigation item to /.
- [x] Verify the existing menu allergy guidance and viewer-local last-updated time without changing menu logic; desktop/320px/390px browser checks and 8 focused tests passed.
## Visual-only finishing pass
- [x] Animate newly flagged guest dishes with a red pulse and sliding supplier-swap banner; add filter guidance and viewer-local timestamps, with reduced-motion support.
- [x] Replace loading text with accessible skeletons, improve kitchen empty states, and add publish/revert/error toasts including label-reader limits and connection failures.
- [x] Verify all six pages at 320, 390, 602 and 1440 pixels; real demo staff access/sign-out and sample review, both isolated publish/live/revert cycles, failure toasts and print behavior; 48 tests passed. No restaurant data changes or site publishing. AI limits use existing returned errors; no new paid AI call was made.
## Public landing page
- [x] Replace the root redirect with the requested hero, audience links, demo buttons, and four-step strip; isolate styling from existing pages.
- [x] Verify all five homepage links, loaded imagery, visible next section, and no overflow at 320px, 390px, and 1440px; existing routing test passes, no browser errors. Restaurant data unchanged; not published.
## Chain view
- [x] Add staff-only locations and alerts, atomic publish/revert propagation, and route-scoped acknowledgements; seed Tempe and three explicitly simulated Sysco Phoenix locations.
- [x] Add chain cards and dock confirmation link; verify real sample publish → three alerts → three persisted acknowledgements → kitchen revert → resolved history and guest menu updates, mobile/desktop, anonymous/non-staff denial. All 46 tests passed; QA log, alert, and account removed. No site publishing.
## Printable kitchen report
- [x] Add staff-gated report, seven-day default period, log-derived summary and history, private thumbnails, and current full allergen chart.
- [x] Verify real demo staff sign-in, signed-out/SSR denial, kitchen link, period selection, desktop/mobile layout, and PDF printing; populated rows verified with isolated records, all 43 tests passed. Real report is empty; existing private thumbnail component reused but no stored photo was available to exercise. No restaurant data changes or publishing.
## Shared substitute library
- [x] Add staff-only known products, atomic scan upserts, durable instant-match metrics, and demo seeds.
- [x] Add recent substitute quick picks, saved-match and changed-label review states, and kitchen library KPI. Fresh AI scans are labeled honestly as post-AI matches.
- [x] Verify two real label analyses with changed allergens and repeat count, authenticated quick-pick publish/revert on mobile and desktop, KPI counts, and anonymous denial; 38 tests passed. QA records cleaned up, demo seeds retained; not published.

## One-tap demo staff access
- [x] Provision a dedicated demo account with a protected staff role and server-only password.
- [x] Add demo sign-in at every staff sign-in prompt and enforce a five-second access-check fallback.
- [x] Verify real one-tap login from dock/kitchen, sign-out, timeout/error fallback, and unchanged staff role checks; 32 regression tests passed. Restaurant records untouched; site not published.

- [x] Create secured Cloud schema and repeatable fictional seed data.
- [x] Build Dock, Guest Menu, and Kitchen shells; root redirects to Dock.
- [x] Verify menu calculation, database reads, staff access, and mobile layout.
- [x] Leave scanning and swap publishing unimplemented.

## Receiving workflow
- [x] Add private photo upload and authenticated analyze-label AI function.
- [x] Add ingredient selection, both demo samples, editable review and explicit confirmation.
- [x] Add atomic publishing, default-allergen diff, recipe-derived impacts, and active-swap protection.
- [x] Verify real analysis, both samples, access rules, storage failure handling, and mobile layouts.
- [x] Document exact test steps; preserve menu and kitchen workflows.

## Live guest allergen menu
- [x] Add public projected substitution warnings and data-free live notifications without exposing inventory.
- [x] Replace exclusion with nine allergen highlight buttons, separate precautionary warnings, and printable full chart.
- [x] Verify two-window publish/revert, fallback polling, chart, and phone layout; document share URL.

## Staff shift dashboard
- [x] Add actual active-swap summary, distinct impacts, today's photo logs, and verified refresh time.
- [x] Add generated briefing, current-origin scannable QR, and complete audit with private photo previews.
- [x] Add confirmed kitchen reverts using existing atomic transaction; preserve audit history.
- [x] Verify two publish/revert cycles, guest chart updates, QR decoding, and mobile layout; document manual setup.

## Public release
- [x] Verify guest access, staff gates, credential safety, and the complete demo/publish/live/revert flow.
- [x] Run the security scan and resolve any critical findings.
- [x] Provision a staff invitation for the team and judges.
- [ ] Accept the staff email invitation and set a password (manual account-owner step).
- [x] Publish publicly and verify the live site, including the QR destination.

## Staff access hardening
- [x] Restrict inventory, recipes, menu source records, history, and label photos to explicitly authorized staff.
- [x] Enforce staff authorization for analysis, publishing, and reverting; retain the invited staff account.
- [x] Verify guest access, staff login, unauthorized-account denial, and publish/live/revert; recheck security findings.

## Demo visual polish
- [x] Compact receiving steps and bring the allergen/dish review summary forward.
- [x] Compact guest cover; expose filters and substitution status immediately.
- [x] Emphasize kitchen briefing and QR; preserve all existing security and print behavior.
- [x] Verify desktop/mobile, public staff gates, full chart printing, QR decoding, and both sample UI cycles using isolated responses; 29 regression tests passed. No restaurant data writes or site publishing.
- [ ] Verify real authenticated sample transactions and AI scanning after an approved staff member signs into the preview; not exercised because this request forbids real data changes and no requester staff session is available.
