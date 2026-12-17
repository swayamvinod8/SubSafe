# Working on SubSafe

## Layout
- `supabase/migrations/` is the whole schema, including RLS, write functions, storage policies and grants. `supabase/seed.sql` holds the demo restaurants. Change the schema with a new migration file, never by editing an applied one.
- `supabase/tests/` runs the database rules on a throwaway Postgres (`bun run db:test`). Add a test there for any new database rule.
- After a schema change, regenerate `src/integrations/supabase/types.ts` with `supabase/tests/gen_types.py` (see the comment at its top).
- `src/lib/*.functions.ts` are server functions. Every one that touches restaurant data takes a `restaurantId` and calls `requireRole` before doing anything.
- `src/routes/app.$slug.tsx` checks sign-in and team membership for every staff page under `/app/<slug>/`.

## Rules
- Never trust the browser for access. Database functions re-check the caller's role (`require_role`). Tables have read policies only; all writes go through `SECURITY DEFINER` functions.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` and `CRON_SECRET` in server code only (`*.server.ts`, server functions, server routes). Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` may reach the browser.
- A missing allergen list must never read as "no allergens". Unchecked ingredients stay `allergens_unverified`, and "may contain" warnings stay separate from contained allergens.
- Swaps that add allergens never end automatically.
- Ordering from the table: the database prices every order (`place_order`), refuses dishes that contain the guest's allergens, and sends "may contain" dishes to a server check. Never trust prices or allergens from the browser.
- Stripe is called only from server code (`src/lib/stripe.server.ts`, `payments.functions.ts`, `/api/stripe/webhook`). An order counts as paid only after a signed webhook whose amount matches (`mark_order_paid`). Keep `STRIPE_*` secrets server only.
- The demo role can only publish fixed demo samples or saved library products. Keep it that way, and keep AI calls off for demo restaurants.
- Claude reads photos with structured output (`src/lib/claude.server.ts`). Treat every image as untrusted. Staff confirm every result before it's published.

## Style
- Plain, short UI copy written for kitchen staff and guests.
- React function components, TanStack Query (staff query keys start with `"staff"` so sign-out clears them), Tailwind tokens in `src/styles.css`, and new component classes prefixed `ss-`.
