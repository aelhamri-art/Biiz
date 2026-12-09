<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Every data table carries workspace_id and RLS via is_member(); cross-project leaks are the main risk.
- Membership changes go through SECURITY DEFINER RPCs (invite_member, claim_invites, remove_member); workspace_members has no direct write policies.
- Public tracking writes (/r/$code, /api/public/track) use the service role and derive workspace from the link code, never from client input.
- Attribution is client-side in /api/public/biiz.js via the `bz` param: first touch and last touch kept in localStorage.
- The kitchen page (/hadal-marketing) is a public URL but shows data only to signed-in workspace members (RLS); missions and inspirations are authored in the cockpit's Page cuisine tab, and uploaded rushes become `contents` rows (type rush, mission_id) in the `rushs` bucket.
- Instagram inspirations accept only HTTPS Instagram post/Reel permalinks and render official Instagram embeds with an external fallback, keeping untrusted URLs out of iframe sources.

- Presentation refinements share semantic tokens and reusable UI components in the global stylesheet; module queries and mutations stay unchanged so visual redesigns cannot alter business behavior.
- HADAL-specific editorial layouts use scoped `hadal-*` presentation classes and bundled illustrative media; shared cockpit styling remains unchanged to isolate kitchen refinements.
- BIIZ Sales Forces lives at /sales (src/components/sales, src/lib/sales.ts) with its own scoped `.biiz-sales` tokens; sales_* tables are workspace-scoped via is_member(), activities/stage history are append-only, and call outcome + next action are written together by the `sales_log_call` RPC (invoker rights) so logs never come from a tel: click alone. External "agent axium" import is deferred: future imports go into sales_accounts with `external_ref`, never via a cross-database link.
- BIIZ is one product with three spaces: Vendre (/sales), Faire connaître (/app, /hadal-marketing) and Piloter (/os). Workspaces still carry an `app` column and each space only lists its own; the shared home /aujourdhui shows only the spaces RLS returns for the signed-in person (a Sales partner sees Vendre only). Cross links go through /aujourdhui, never by reading another space's data inside a space.
- Maximus is BIIZ's single AI (the Sales voice coach, formerly Aximus, carries the same name; internal identifiers keep `aximus`). Its text answers (src/lib/maximus.functions.ts) read only through the caller's RLS-scoped client, never write, send a bounded context wrapped in `<donnees_biiz>` as data, and never run on demo rows. The daily brief is generated once per person and per day and every call first goes through the `maximus_consume` RPC (table maximus_usage, migration 0016): 2 briefs and 20 questions per person and Paris day, and Maximus refuses rather than spends when the counter is unavailable.
- Sales Coach and live-call help share the presentation-only CoachMoment fed by mergePlaybook; practice and calming state stays local and never records CRM activity, preserving team overrides and call integrity.
- Aximus (Sales voice coach) runs through the persistent /api/live relay (src/lib/live-relay.server.ts): the browser sends its access token + Sales workspace id in app.start, the relay verifies them with an RLS-scoped client before opening the paid Gateway session, and its backend tools read the CRM read-only and write only the caller's own sales_coach_notes. Performance debriefs may add at most 1600 characters of visible facts, delimited as data rather than instructions.
- Sales partner accounts are created by any Sales member through the createSalesPartner server function (admin createUser + invite_member as the caller); /sales/auth is the Sales sign-in page and the auth gate sends /sales* there.
- Marketing V1.1 chain is Campaign → Content (créa) → Distribution (one row per channel, never duplicate the créa) → Link → Click/Event → revenue; attribution and CPA/ROAS are pure functions in src/lib/marketing.ts so the rules stay testable and UI-agnostic.
- Ad spend is entered manually in ad_performance; `external_id`/`synced_at` are reserved for a future Meta/Google sync so no schema change is needed later.
- Member roles live on workspace_members.role (owner/editor/contributor/viewer, default editor to keep the open model); policies use can_write()/can_delete() so contributors cannot delete campaigns, links or contents.
- Publishing cadence is stored per workspace in workspaces.cadence (edited in the Dashboard) and read by the kitchen page; never hardcode a cadence again.
- BizOS (/os live, /os/demo sandbox; the previous form-based console stays at /os/console for team, finance, routines, import/export) lives in src/components/bizos with pure rules in src/lib/bizos.ts; it reads/writes only existing os_* tables through one Backend interface (live = Supabase RLS, demo = in-memory fictional rows, always labelled), so the demo exercises the real UI without touching data.
- HADAL M01 workbook data lives in contents.source_id (unique per workspace), story_templates, story_cycle and shooting_briefs (workspace RLS via can_write/can_delete); measurement rules are pure functions in src/lib/hadal-m01.ts returning null for unmeasured data so "absent" never renders as 0.
- Product logic lives in docs/biiz/PRODUIT.md (founder first, then team, then other companies through membership and RLS only). Every screen has an address: /app?v=<synthese|planifier|produire|diffuser|mesurer>&s=<screen>&w=<workspace>, /sales?zone=&ws=&account=; /data only redirects to Mesurer → Données. Keep panels and queries unchanged when regrouping.
- The night signature is token-only: `html[data-biiz-theme="night"]` (set by /app and /auth) and `.bz-scope` (Aujourd'hui, BizOS, landing). Sales keeps its scoped `.biiz-sales` identity; /hadal-marketing keeps its editorial `hadal-*` look.
- Loukas (Piloter → Loukas, owner only) turns a client brief into a cadrage, a maquette, an SOP + project + missions, a recette and a launch, stored in os_builds (migration 0018). Rules are pure in src/lib/loukas.ts; generations go through src/lib/loukas.functions.ts (owner check + `maximus_consume` kind 'build', 8 per day, never writes). Maquettes render only in an iframe with sandbox="allow-scripts" and a no-network CSP; a build reaches "En ligne" only with every recette and launch item checked and an HTTPS production URL. Loukas never deploys anything itself.
- Migrations on Lovable Cloud are applied by Lovable's agent (run_sql), not by pushing files: 0015, 0016 and 0017 are applied, 0014 is not and must never be; check the database before assuming a migration file is live.
