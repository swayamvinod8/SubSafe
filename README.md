# SubSafe

**Allergen menus are a snapshot. SubSafe makes them live.**

When a distributor swaps a sauce or a bun for another brand, the restaurant's allergen menu can be wrong by lunch. SubSafe catches the swap at the back door: staff scan the substitute's barcode or photograph its label and check it against the physical label. Then every guest menu, printed chart and kitchen screen updates.

Started at VillageHacks Lite '26 (3rd place), then rebuilt as a full product.

## What's in it

**Guests** (`/r/<restaurant>`)
- Pick any number of allergies. Every dish says **Safe for your allergies**, **Not safe: contains …**, or **Ask staff** (for a "may contain" warning only).
- Safe dishes sort first, and there's an option to hide the rest. Allergies can be remembered on the phone.
- A "Changed today" banner when a supplier swap touches your allergies. Updates arrive live, with polling as a backup.
- A printable allergen chart.

**Receiving dock**
- Four steps: Pick, Scan, Review, Done.
- Camera barcode scanning (UPC/EAN), with a typed fallback.
- A shared product library. A barcode another kitchen confirmed is an instant match, labelled "Confirmed by 3 kitchens". If a product's label changed recently, the screen says which allergens moved.
- Label-photo reading with Claude for products with no barcode match. Staff check and correct every allergen before publishing.
- Shows exactly which dishes gain which allergen, and asks how long the brand will be used.

**Kitchen**
- A **pre-shift board** for the TV on the pass: today's swaps in large type, refreshing on its own.
- A daily "Still using Brand B Teriyaki?" check, with Yes / Ran out / Back to usual / change the end date.
- Swaps that add no allergens end on their own after their end date. Swaps that add allergens stay until a person ends them.
- Route alerts: a swap at one location warns every restaurant on the same distributor route.
- Full swap history with label photos, and a printable report.

**Restaurants**
- Sign up, create one or more restaurants, and invite managers and staff by email.
- Menu import from a CSV template or a photo of the menu. The photo import never guesses allergens; imported ingredients stay flagged until someone confirms them.
- A sandboxed public demo at `/demo`, kept separate from the product pages, that resets nightly.

## Stack

TanStack Start (React 19) · Supabase (Postgres with row-level security, Auth, Storage, Realtime) · Claude API for photo reading · Vercel.

All writes go through database functions that check the caller's role in that restaurant. Every table has `restaurant_id`, and composite foreign keys stop one restaurant's records from linking to another's.

## Run it

See **[docs/SETUP.md](docs/SETUP.md)** for Supabase, Vercel and the demo account.

```bash
bun install
cp .env.example .env
bun run dev
bun run test && bun run db:test
```

## Not a guarantee

SubSafe records what staff confirmed against the label. It doesn't certify food safety or legal compliance, and a missing "may contain" warning doesn't mean there's no cross contact. The demo restaurants are fictional.
