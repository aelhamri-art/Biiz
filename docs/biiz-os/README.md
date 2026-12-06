# BIIZ OS — release candidate
Authenticated route: /os. Existing Sales, Marketing and Data stay separate. No customer data, private plan, credentials, or live payments are committed.
## Implemented
- Owner-only organisations, email-confirmed member invitations and revocation; executor sees own tasks and relevant SOPs.
- Goals, projects, immutable SOP versions, missions, dependency readiness, effort budgets, three daily priorities, proof and management validation, step-by-step persistent checklists.
- Audited explicit replanning, blockers, inbox capture and triage, decisions, manual receivable/receipt ledger, weekly review, export, recurring mission templates.
- Transactional private JSON onboarding; repeated import key returns same organisation. Input files are private, never stored in repository.
- Optional owner-only contextual AI advice using existing gateway, no mutation or automatic invocation, explicit possible cost consent.
## Release procedure
1. Require OS, Sales and Data workflows green at the exact intended head. OS checks include production build, JS tests and disposable PostgreSQL 17 migration plus authorization tests using a minimal auth fixture. This is not a full browser or cloud Auth integration test.
2. The only schema source of truth is `drizzle/migrations/0013_biiz_os_core.sql`, with registered journal/snapshot. The existing repository uses custom SQL migrations and empty ORM schema snapshots. Do not execute DDL directly in Lovable's query console; use the supported migration pipeline on the actual BIIZ cloud database. Do not point to an unrelated client database. Backup before applying. Inspect and reconcile generated database types; no service role in browser.
3. Before publish verify authenticated smoke tests using two separate real accounts and two organisations; compare exact deployed commit, test signup/return /os, invited user, proof + SOP gating, revocation, receipts, import retry and no cross-tenant access. Run provider security checks. Verify existing /sales /app /data.
4. Only after these checks, publish with the existing domain. If database not migrated, do not expose a broken route as delivered. Never report tests as passed for a newer head unless those exact checks passed.
5. Owner imports private plan files through /os or creates organisations, reviews proposed SOPs and assigns members. Import records declared outstanding amounts, not receipts. No automatic ads, budgets, or contract actions.
## Remaining hardening / later increments
- Browser E2E and real Auth/PostgREST staging verification; operational backup restore drill and generated database type reconciliation.
- Automatic server-side daily job (current routines materialise on explicit owner action), cross-module Sales/Marketing/Data read-only mapping with authorisation, rich KPI progress and consolidated portfolio reporting, configurable roles beyond owner/executor.
- AI gateway depends on existing credentials/credits, not needed for core workflow. No automatic actions or paid inference by default.
- All targets and schedules remain subject to owner approval.
