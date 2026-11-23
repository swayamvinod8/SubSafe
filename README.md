# Welcome to your Lovable project

## SubSafe demo

Mesa Street Kitchen is fictional. This is an allergen-record prototype, not a food-safety guarantee.

- `/dock`: staff ingredient selection, private label photos, AI analysis, editable allergen review, atomic publishing, and explicit active-swap reversion.
- `/menu`: eight dishes and current allergens computed in the database from static allergens and linked active ingredients. Search, select one of nine allergens to highlight matching records, or print the full chart. Separate “may contain” warnings are never counted as contained ingredients.
- `/kitchen`: staff sign-in, active-swap summary, pre-shift briefing, current-origin guest-menu QR, full audit history, and confirmed standard-brand reverts. Root `/` redirects to `/dock`.

### Test the connected data

1. Open `/menu`: Teriyaki Chicken Bowl costs $15.50 and lists Soybeans. Street Wok Fried Rice lists Eggs and Soybeans; Crispy Calamari Bites lists Shellfish.
2. Select Soybeans: all eight dishes remain, with four highlighted as containing Soybeans.
3. In Lovable Cloud, provision a staff email/password account, then ask Lovable to approve that account as staff. A protected staff authorization entry is required; merely creating or signing in to an account grants no private access. Public signup is disabled; no staff profiles are stored.
4. Sign in at `/kitchen`: six ingredient records and eight dishes. With untouched seeds there are zero active substitutions and no history. House Teriyaki Glaze links to exactly four dishes.
5. Open `/dock` while signed in: current brands, allergens, and recipe counts load. Sign out: inventory is hidden and `/kitchen` shows sign-in again.

The schema migration includes repeatable seeds with stable unique names and conflict handling. Anonymous clients can execute only the narrow guest-menu read; they cannot read private inventory/history or write any table. Authenticated staff publish/revert through atomic database functions; direct table writes remain unavailable. Temporary QA accounts, swaps, logs and photos used during verification were removed and original seed data restored.

### Test the receiving workflow

**Real scanner**
1. Sign in with a provisioned staff account at `/kitchen`, then open `/dock`.
2. Select House Teriyaki Glaze. If it has an active swap, click **Revert active swap**, then **Confirm revert** first.
3. Click **Take or upload label photo**. On a phone, use the camera or photo picker; on desktop, select a clear JPEG, PNG or WebP under 10 MB. Include the full ingredients and allergen statements. HEIC must be converted to JPEG first.
4. Wait for private storage and AI analysis. Review the photo, product, brand, visible ingredient text, confidence, and any incomplete-label warnings. Contained allergens and “may contain” warnings are separate selections.
5. Edit brand, text and selections to match the physical label. New contained allergens are compared with the base ingredient's defaults and highlighted red. The four affected dishes come from saved recipe links.
6. Check **I checked the label…**, then **Confirm and Publish**. Open `/menu` and confirm the four linked dishes reflect the confirmed contained allergens. “May contain” warnings are recorded separately, not inserted into the guest contained-allergen union.
7. Reopen `/dock`: it blocks replacement until you explicitly revert. Revert when finished to restore original allergens. Uploaded photos remain private and referenced in the substitution history.

**Teriyaki sample**
1. Click **Demo: Teriyaki with added Sesame**; it selects House Teriyaki Glaze automatically.
2. Review Demo Brand B Teriyaki, `water, soy sauce, sugar, sesame`, and contained Soybeans + Sesame. Only Sesame is new; four dishes are affected. This sample is explicitly not AI-analyzed.
3. Check the confirmation and publish. `/menu` shows Sesame on Teriyaki Chicken Bowl, Crispy Glazed Wings, Street Wok Fried Rice, and Chicken Lettuce Wraps; Fried Rice retains Eggs.
4. Return to `/dock`, click **Revert active swap**, then **Confirm revert** before running it again.

**Bun sample**
1. Click **Demo: Bun with added Milk and Sesame**; it selects Brioche Burger Bun automatically.
2. Review Demo Brand B Bun, `wheat flour, milk, sesame`, and contained Wheat + Milk + Sesame. Milk and Sesame are new; two dishes are affected.
3. Check the confirmation and publish. `/menu` lists Wheat, Milk and Sesame on Sonoran Smash Burger and Crispy Chicken Sandwich.
4. Revert at `/dock` to restore the original bun brand and Wheat-only allergens.

**Errors and access**: interrupt a photo upload to see an honest storage error; no review or publish is created. Invalid AI output, network failures and usage limits show safe errors with the demos available. Low-confidence/unreadable labels require staff correction and explicit confirmation; missing text is not guessed. Signing out hides all staff photo and publishing controls. Active-swap races are rejected by the database row lock and unique active-log constraint. The ingredient update and log insertion occur in the same transaction.

`analyze-label` is implemented as the app-internal `analyzeLabel` TanStack server function, using the supported AI Gateway SDK and GPT-6.1 Sol vision, rather than a separate Supabase Edge Function. Credentials and inference remain server-side. No `/menu` or `/kitchen` workflow was changed.

Regression tests: `bunx vitest run src/test/kitchen-data.test.ts src/test/guest-menu.test.tsx src/test/label-review.test.ts src/test/subsafe-data.test.ts src/test/app-routing.test.tsx`.

This project was built with [Lovable](https://lovable.dev).

### Test the live guest menu on a phone

1. Open `https://id-preview--0be0185f-6d7f-4b6c-aa2e-7b0ee8b8d78c.lovable.app/menu` on your phone and select **Sesame**. Keep all eight dishes visible; unlisted dishes say “Not listed in current records.”
2. In a second window or device, open `/kitchen` and sign in with a provisioned staff account, then open `/dock`.
3. Choose **Demo: Teriyaki with added Sesame**, review the label and selections, check the staff confirmation, and click **Confirm and Publish**.
4. Without refreshing the phone, exactly four dishes should say **Contains Sesame.** and **Updated: ingredient substitution.**: Teriyaki Chicken Bowl, Crispy Glazed Wings, Street Wok Fried Rice, and Chicken Lettuce Wraps. Fried Rice retains Eggs.
5. Tap **Print allergen chart**. The browser opens its print/share dialog (options depend on the phone). The landscape chart includes all eight dishes and nine allergen columns regardless of the search, with the same four Sesame marks, restaurant name, update time, and staff reminder.
6. Revert the active glaze swap at `/dock`. The phone and chart return to original records without a refresh. To test fallback, block the Realtime WebSocket: the menu checks again every two seconds.

The preview link is for testing and may require Lovable preview access. The app has not been published. For a publicly shareable guest link, publish the app and share the resulting site URL with `/menu` appended; no staff sign-in is required for the guest menu. Staff accounts are provisioned in Lovable Cloud, not through public signup.

Live guest notifications carry no private row data. Guests only re-read a narrowly projected menu. Subscriptions and fallback polling stop when leaving the menu. The printable chart refreshes the records before opening the dialog; a failed refresh prevents printing an unverified chart.

### Staff briefing, QR and reliable reset

1. Provision a staff account in Lovable Cloud's Users area and have the owner approve its staff access if you do not already have one; public signup stays disabled.
2. Sign in at `/kitchen`, open `/dock`, and publish the reviewed Teriyaki demo sample.
3. Return to `/kitchen`: verify **1 active substitution**, **4 distinct dishes affected**, a briefing naming Demo Brand B Teriyaki and newly added Sesame, and an ACTIVE audit row showing the actual timestamp, glaze ingredient, four affected dishes, and DEMO_SAMPLE. Demo samples do not increment **Scans logged today**; that count includes only published PHOTO records in your local calendar day. Unpublished analyses are not audit records.
4. Click **Copy briefing** to copy the actual current updates. Scan the 240-pixel QR with your phone camera; its destination is the current site's `/menu`. Select Sesame and check the four linked dishes.
5. Click **Revert to Standard Brand**, review the restoration details, and confirm. Verify zero active substitutions, an empty briefing, and the preserved audit row marked REVERTED with its revert time. The open guest menu and its print chart return to the standard recorded allergens.
6. Repeat the same publish/revert cycle. The earlier audit row remains and a new one records the second cycle.

The dashboard checks authenticated records every ten seconds and includes a manual **Refresh records** button. The refresh time is the last successful read, not a claim of ongoing synchronization. If checking fails it warns that records may be stale. Real PHOTO audit rows resolve short-lived thumbnails only through staff-authorized storage; sample rows never show a fabricated photo.

**Manual setup for judges:** the regular `id-preview--…` URL requires a Lovable login and project access by default. Click **Publish** in the editor (top right on desktop, bottom right in mobile Preview), choose public access, and publish the app. Then open `/kitchen` on that published origin: its QR automatically points to the public `/menu` on the same site, which judges can open without staff sign-in. For temporary review instead, **Share → Create shared preview link** provides a no-Lovable-login link, normally expiring after seven days. The app has not been published by this dashboard update; scanning a sandbox/regular preview QR is not a verification that a judge's phone can reach a public deployment.

## Build with Lovable

### Security hardening

The four private source tables now require an explicit, owner-managed staff role instead of accepting any signed-in account. Private photo uploads, team photo reads, deletion, label analysis, publishing, and reverting require the same approval. Staff share this single restaurant's records and photos, but cannot grant or modify roles. Guest access remains limited to the projected menu and data-free live notifications.

The existing invited staff account retains its approval; accepting its invitation and setting a password still completes login setup. Future staff accounts need a separate owner-approved role assignment. The public site is https://dishlink-pantry.lovable.app/menu. Frontend changes must be republished to update the public site; database access restrictions apply immediately.

Security regression tests: `bunx vitest run src/test/staff-access.test.ts` plus the existing regression suite. Check signed-out and signed-in non-staff clients cannot read any of the four private tables, grant themselves a role, upload/read photos, analyze labels, publish, or revert. Approved staff must complete the demo → publish → four live dish updates → confirmed revert flow.

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
