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
- Keep presentation feedback client-side: viewer-local timestamps hydrate in the browser, live dish animation compares successive menu snapshots, and toasts reuse existing workflow results without changing mutations.
- Keep / as a public introduction linking to the existing /dock, /menu, and /kitchen surfaces, with staff-gated /kitchen/report and /kitchen/network subpages; isolate landing styles so workspace behavior stays unchanged.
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

- Keep visual demo verification isolated with mocked mutations when restaurant data must remain untouched; do not infer successful database transactions from simulated UI checks.
- Demo sign-in uses a fixed pre-provisioned account and server-only password; the public sign-in function accepts no identity and verifies the protected staff role before returning a session.
- Bound staff identity checks to five seconds and discard superseded results so access failures show sign-in rather than leave private views pending.
- Keep the shared product library staff-only; atomically store analyzed labels with before/after allergen snapshots and private object paths, never signed photo URLs.
- Count instant selections separately from AI scans, excluding seeded records; a post-AI identity match is not an AI-free scan.
- Publish known-product reviews through the existing atomic substitution function, retaining label confirmation and a distinct KNOWN_PRODUCT audit source.
- Render reports behind the existing validated staff shell using authenticated inventory and the current public menu Query snapshot; confirmation percentages reflect the enforced publish attestation, not independent verification.
- Link route alerts to substitution logs using transactional insert/status triggers so every publish source creates one alert and reverts resolve it; acknowledge only through a staff-checked, row-locked route-scoped RPC.
