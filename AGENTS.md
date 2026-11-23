<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## SubSafe architecture
- Keep exactly three content surfaces at /dock, /menu, and /kitchen; / only redirects to /dock so the receiving workspace opens first.
- Guest reads use guest_menu_live, a narrow public projection built on guest_menu with aggregate warnings and swap diffs; never expose inventory or logs to anonymous visitors.
- Kitchen is a public sign-in shell with private authenticated server-function reads; provisioned staff accounts have no public signup. Dock publishing and reverting use authenticated database transactions, with no direct table-write policies.
- Staff access requires a protected public.user_roles staff entry: enforce it in private read policies, photo policies, server handlers, and atomic mutations; only owner-managed provisioning grants roles, never signup or editable metadata.
- Load menu through Query-backed loaders; load private inventory with suspense only after validated staff identity, keeping private data out of public SSR.
- Label analysis uses the AI Gateway SDK in analyze-label.functions.ts with the workspace vision default; no separate Supabase Edge Function is created because app-internal work runs on TanStack server functions.
- Store label photos as private object paths, validate ownership before analysis/publishing, and resolve previews with short-lived authenticated Storage URLs.
- Derive swap diffs from default allergens and recipe impacts inside the atomic database function; row-lock the ingredient and reject every active-swap overwrite.
- Guest live updates use data-free public broadcasts to invalidate the Query menu, with two-second polling while disconnected; private table subscriptions would expose inventory.
- Print the full unfiltered menu from the same Query snapshot as the guest cards so the chart cannot diverge from displayed records.
- Kitchen summaries and briefings derive only from authenticated inventory and active logs; distinct impacts use recipe IDs and today's scans count published PHOTO records in the viewer's local day.
- Kitchen reverts reuse the atomic authenticated transaction and retain logs; photo thumbnails use short-lived authenticated Storage URLs, never public paths.
- Generate the guest QR from the browser's current origin after mount, so publishing changes its destination without hardcoded deployment URLs.
