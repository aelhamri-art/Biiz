# BIIZ OS — foundation (draft, not production)
New authenticated module /os within BIIZ. Existing /sales, /app, /data remain unchanged. No paid dependency, no new project, no live data seeded. No private customer or employee data in this public repository.
## Product contract
- Today: max three executable priorities, personal missions, blocked work, validation queue.
- Objectives -> projects -> missions -> proof -> manager validation; no automatic declarations of success.
- Inbox capture, SOP library (pole, steps, version), organisation membership, roles and isolation.
- Owner decides, creates objectives, assigns work and validates; executor sees own tasks and relevant SOPs, can submit evidence and escalate blockers. Never silently change goals.
- Separate organisations even if one person owns several. No automatic import or duplicate of Sales/Marketing/Data. Later connect read-only metrics via authorised workspace mappings.
## Release gates
1. Inspect cloud DB and migration history. Review SQL draft in this folder; apply only in isolated test DB; reconcile Drizzle journal and generated Supabase types.
2. Build/lint/test the existing BIIZ app and new module. Test real two-user scenarios: owner and executor, rejected cross-organisation queries, forbidden status transitions, evidence required, no access to unrelated SOPs, refresh persistence. Auth redirects and /sales /app /data regression checks.
3. Validate responsive keyboard/mobile UI and error handling. Backup/export and restore drill. No production deploy until gates pass.
4. Configure real organisations, objectives, contracts, projects, roles and SOPs through private authenticated UI only. Never commit customer balances or names.
## Subsequent increments (not included in first slice)
Recurring tasks, SOP immutable publication revisions and step checklists, capacity-aware planning/dependencies, secure email onboarding, finance ledger with verified receipts, KPI integrations, decision journal, daily briefing and deterministic automation, AI suggestions with approval, audit/export/restore UI. No external API or paid inference by default.
