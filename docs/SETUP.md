# Setting up SubSafe

SubSafe runs on three services, all with free tiers:

- **Supabase**: the database, sign-in, private photo storage and live updates
- **Vercel**: hosts the site and runs the daily job
- **Anthropic API**: reads label photos and menu photos (optional; barcodes and typed labels work without it)

Plan on about 30 minutes.

## 1. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com). Pick the region closest to you.
2. Open **SQL Editor → New query**. Paste all of `supabase/migrations/20261216000000_subsafe.sql` and run it.
3. Open another new query, paste `supabase/seed.sql` and run it. This adds the four fictional demo restaurants (Mesa Street Kitchen in Tempe, Scottsdale, Phoenix and Chandler), their menus, two demo sample labels and three demo barcodes. It is safe to run again.
4. Check **Storage**: a private bucket called `label-photos` should exist. The migration creates it.

If you use the Supabase CLI instead: `supabase link --project-ref YOUR-REF`, then `supabase db push`, then run the seed file in the SQL editor.

## 2. Set up sign-in

In **Authentication → URL Configuration**:

- **Site URL**: your Vercel address, for example `https://subsafe.vercel.app`
- **Redirect URLs**: add `https://subsafe.vercel.app/**` and `http://localhost:8080/**`

Keep **Authentication → Providers → Email** on, with **Confirm email** turned on. New owners confirm their email, then land on `/onboarding` to create a restaurant.

Diners sign in to save their allergies with an emailed link (no password), which uses the same email sender.

The free Supabase email sender only allows a few emails an hour. Before you share the site widely, add your own SMTP sender under **Authentication → Emails**.

## 3. Create the demo account

The `/demo` page has a button that signs everyone into one shared account. That account only gets the `demo` role in the four demo restaurants. In the demo it can publish the fixed sample labels and saved barcodes, but it can't type its own label text, upload photos, use AI readings, edit menus or invite anyone. The demo resets every night.

1. **Authentication → Users → Add user → Create new user.** Email `demo.staff@subsafe.demo`, a long random password, and tick **Auto Confirm User**.
2. Copy the new user's ID, then run this in the SQL editor:

   ```sql
   select public.setup_demo_user('PASTE-THE-USER-ID-HERE');
   ```

   It returns `4` (one row per demo restaurant).
3. Put the same password in `SUBSAFE_DEMO_STAFF_PASSWORD` (next step).

## 4. Get an Anthropic API key (optional)

Create a key at [console.anthropic.com](https://console.anthropic.com) and add some credits. Each restaurant is capped at 100 photo readings a day (`dailyAiScanLimit` in `src/lib/analyze-label.functions.ts`). The demo never uses AI credits.

Without a key, photo reading shows "Photo reading is not set up yet". Barcodes, saved products and typed labels still work.

## 5. Deploy on Vercel

1. Import the GitHub repo at [vercel.com/new](https://vercel.com/new). Keep the detected settings. The build command is `bun run build`, and the build writes Vercel's output folder itself.
2. Under **Environment Variables**, add every name in `.env.example`:

   | Name | Where it comes from |
   | --- | --- |
   | `VITE_SUPABASE_URL`, `SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | the publishable / anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret / service_role key (server only) |
   | `ANTHROPIC_API_KEY` | step 4 |
   | `CRON_SECRET` | any long random string, for example from `openssl rand -hex 32` |
   | `SUBSAFE_DEMO_STAFF_EMAIL`, `SUBSAFE_DEMO_STAFF_PASSWORD` | step 3 |

   | `STRIPE_*` (optional) | step 5b |

3. Deploy. Then go back to step 2 and set the Site URL to the real address if it changed.

The daily job is already in the build config (`vite.config.ts`). It runs `/api/cron/daily` at 10:00 UTC (3 AM in Arizona). The job ends expired swaps that added no allergens, cancels card orders that were never paid, retries any refund Stripe didn't take, and resets the demo restaurants. You can see it under **Project → Settings → Cron Jobs**. To run it by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-SITE/api/cron/daily
```

## 5b. Card payments with Stripe (optional)

Without Stripe, guests order from the table and pay their server, and staff tap **Mark paid**. With Stripe, guests pay in the app and the money goes straight to each restaurant's own Stripe account (Stripe Connect, Express accounts).

1. In the [Stripe dashboard](https://dashboard.stripe.com), turn on **Connect** and start in **test mode**.
2. Add `STRIPE_SECRET_KEY` (Developers → API keys → Secret key) to Vercel. Enter it in Vercel directly; don't paste it anywhere else.
3. Developers → Webhooks → **Add endpoint** `https://YOUR-SITE/api/stripe/webhook`:
   - "Your account" events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
   - A second endpoint for "Connected accounts" events: `account.updated`. Put its signing secret in `STRIPE_CONNECT_WEBHOOK_SECRET`.
4. Redeploy. A restaurant owner opens **Tables & QR → Connect Stripe** and finishes Stripe's sign-up. Card payments turn on when Stripe says the account can take charges.

When a server takes a "may contain" dish off a paid order, SubSafe refunds the exact difference (dish, tax and tip) through Stripe. The demo restaurants never take card payments.

## 6. Run it locally

```bash
bun install
cp .env.example .env      # fill in the values
bun run dev               # http://localhost:8080
```

Checks:

```bash
bun run test              # app logic (vitest)
bun run db:test           # database rules, on a throwaway local Postgres 16
npx tsc --noEmit
bun run build
```

`db:test` needs `initdb`, `pg_ctl` and `psql` (Postgres 16) on your PATH. It never touches your Supabase project.

## 7. Try it end to end

Open `/demo` on a laptop. It walks you through this:

1. Scan its QR code with your phone to open the guest menu with a sesame allergy picked. Everything with teriyaki glaze shows as safe.
2. On the laptop, click **Open the receiving dock**. Pick **House Teriyaki Glaze**, type barcode `000000100017` (or use the demo sample), tick the label checkbox and publish.
3. The phone updates within a second: the teriyaki dishes now say "Not safe: contains Sesame", with a "Changed today" banner.
4. Open **Kitchen**. The swap is in the briefing, and **Open pre-shift board** shows it in large type.
5. Open the Scottsdale demo restaurant from the account menu. **Route alerts** has a heads-up from Tempe.
6. Back in Tempe, use **Back to usual** to undo it.

Then try ordering:

1. On your phone, open `/t/mesakit004` (table 4 at the Tempe demo restaurant), or print the codes from **Tables & QR**.
2. Pick Sesame, add the Brioche Burger (it may contain sesame after a bun swap) and a salad, and send the order.
3. On the laptop, open **Orders**. The ticket says `ALLERGY: SESAME` and waits in **Server check**. Tap **Safe** or **Take off**; the phone updates.
4. Move it through **Start cooking**, **Mark ready** and **Served**. Tap **Server** on the phone to see a request appear on the board.

To try a real restaurant, sign up with your own email, create a restaurant, and import a menu from the CSV template or a menu photo.

## Retiring the old Lovable project

This version doesn't use any Lovable services. The old Lovable Cloud database is separate: nothing here reads from it. Once the new site works, you can pause or delete the Lovable project. The old links `/menu`, `/dock` and `/kitchen` redirect to the demo restaurant.
