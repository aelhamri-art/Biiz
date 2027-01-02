#!/usr/bin/env bash
# Acceptance tests for migration 0019 (BIIZ agents) on a throwaway Postgres 16 with Supabase stubs.
# Usage: PGHOST=... PGPORT=... tests/sql/run-agent-tests.sh   (database "biiz_agents_test" is recreated)
set -uo pipefail
cd "$(dirname "$0")/../.."
DB=biiz_agents_test
psql -q -U postgres -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
P="psql -X -q -U postgres -d $DB -v ON_ERROR_STOP=1"
$P -f tests/sql/supabase_stub.sql >/dev/null
$P -f drizzle/migrations/0013_biiz_os_core.sql >/dev/null 2>&1 || { echo "0013 failed"; exit 1; }
$P -f drizzle/migrations/0019_os_agents.sql >/dev/null 2>&1 || { $P -f drizzle/migrations/0019_os_agents.sql; exit 1; }
$P -f drizzle/migrations/0019_os_agents.sql >/dev/null 2>&1 || { echo "0019 is not re-runnable"; exit 1; }
for f in drizzle/migrations/0020_os_agents_oauth.sql drizzle/migrations/0020_os_agents_oauth.sql; do $P -f $f >/dev/null 2>&1 || { $P -f $f; exit 1; }; done
for f in drizzle/migrations/0022_os_daily_reports.sql drizzle/migrations/0022_os_daily_reports.sql; do $P -f $f >/dev/null 2>&1 || { $P -f $f; exit 1; }; done
$P -f drizzle/migrations/0023_axium_project_profiles.sql >/dev/null 2>&1 || { $P -f drizzle/migrations/0023_axium_project_profiles.sql; exit 1; }
$P -f drizzle/migrations/0021_os_playbook_runs.sql >/dev/null 2>&1 || { $P -f drizzle/migrations/0021_os_playbook_runs.sql; exit 1; }
$P -f drizzle/migrations/0024_axium_project_operations.sql >/dev/null 2>&1 || { $P -f drizzle/migrations/0024_axium_project_operations.sql; exit 1; }
# Actual tracked marketing migrations on the same disposable database.
$P <<'SQL' >/dev/null || exit 1
-- Hosted Supabase service_role bypasses RLS; reproduce only in this CI container.
alter role service_role bypassrls;
create schema storage;
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
SQL
for f in drizzle/migrations/0000_migration.sql drizzle/migrations/0001_team_events_archive.sql drizzle/migrations/0002_create_contents.sql drizzle/migrations/0010_marketing_v1_1_campaigns.sql drizzle/migrations/0017_biiz_companies.sql drizzle/migrations/0025_axium_project_tracking.sql drizzle/migrations/0026_axium_contract_finance.sql drizzle/migrations/0016_maximus_usage.sql drizzle/migrations/0018_loukas_builds.sql drizzle/migrations/0027_axium_studio_dossier.sql drizzle/migrations/0028_axium_run_controls.sql; do
  $P -f "$f" >/dev/null 2>&1 || { $P -f "$f"; exit 1; }
done
$P -f tests/sql/agents_setup.sql >/dev/null || exit 1
pass=0; fail=0
OWNER=00000000-0000-0000-0000-00000000000a; OTHER=00000000-0000-0000-0000-00000000000b
ORG=10000000-0000-0000-0000-000000000001; ORG2=10000000-0000-0000-0000-000000000002
as_owner() { echo "set role authenticated; select set_config('request.jwt.claim.sub','$1',false);"; }
q() { psql -X -q -At -U postgres -d $DB -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
ok() { if [[ "$2" == *"$3"* ]]; then pass=$((pass+1)); echo "  ok   $1"; else fail=$((fail+1)); echo "  FAIL $1"; echo "       expected: $3"; echo "       got: ${2:0:400}"; fi; }
api() { q "set role anon; select public.agent_api('$1','$2','$3'::jsonb, ${4:-null});"; }

echo "Admin"
TOK=$(q "$(as_owner $OWNER) select public.os_agent_create('$ORG','DG IA',array['read','missions','plan','decisions','reports'])->>'token';" | tail -1)
ok "owner creates an agent, token returned once" "$TOK" "biiz_ag_"
ok "token is stored hashed only" "$(q "select count(*) from os_agents where token_hash = encode(extensions.digest('$TOK','sha256'),'hex') and position('$TOK' in row(os_agents.*)::text)=0")" "1"
ok "hash column not readable by users" "$(q "$(as_owner $OWNER) select token_hash from os_agents;")" "permission denied"
ok "owner lists the agent" "$(q "$(as_owner $OWNER) select name from os_agents;")" "DG IA"
ok "another owner cannot see it" "$(q "$(as_owner $OTHER) select count(*) from os_agents;" | tail -1)" "0"
ok "another owner cannot create an agent on Axium" "$(q "$(as_owner $OTHER) select public.os_agent_create('$ORG','x',array['read']);")" "forbidden"
ok "anon cannot create an agent" "$(q "set role anon; select public.os_agent_create('$ORG','x',array['read']);")" "permission denied"
ok "agent identity cannot sign in (banned, no password)" "$(q "select banned_until > now() + interval '900 years' and (raw_app_meta_data->>'biiz_agent')::boolean from auth.users u join os_agents a on a.user_id=u.id")" "t"
AGENT_USER=$(q "select user_id from os_agents limit 1")

echo "Authentication"
ok "garbage token refused" "$(api 'nope' context '{}')" "agent_unauthorized"
ok "well-formed unknown token refused" "$(api 'biiz_ag_00000000_0000000000000000000000000000000000000000' context '{}')" "agent_unauthorized"
ok "anon cannot read os_tasks directly" "$(q "set role anon; select count(*) from os_tasks;")" "permission denied"
CTX=$(api "$TOK" context '{}')
ok "context returns the org" "$CTX" '"name": "Axium"'
ok "context does not leak the other org" "$( [[ "$CTX" == *"Other project"* ]] && echo leak || echo clean)" "clean"

echo "Project business profile"
PROFILE=$(q "$(as_owner $OWNER) select public.os_configure_project('$ORG','30000000-0000-0000-0000-000000000001',0,'growth','active','Fixture client','{\"services\":\"SEO\",\"sources\":\"account fixture\"}'::jsonb,'qualification fixture');" | tail -1)
ok "owner configures existing project" "$PROFILE" '"project_kind": "growth"'
ok "agent reads actual project configuration" "$(api "$TOK" get_project '{"id":"30000000-0000-0000-0000-000000000001"}')" '"services": "SEO"'
ok "agent discovers qualified project" "$(api "$TOK" context '{}')" '"project_kind": "growth"'
ok "agent cannot read other organization project" "$(api "$TOK" get_project '{"id":"30000000-0000-0000-0000-000000000002"}')" "project_not_found"
ok "stale edit rejected" "$(q "$(as_owner $OWNER) select public.os_configure_project('$ORG','30000000-0000-0000-0000-000000000001',0,'studio','active','Fixture','{}','stale');")" "project_conflict"
ok "other owner cannot edit project" "$(q "$(as_owner $OTHER) select public.os_configure_project('$ORG','30000000-0000-0000-0000-000000000001',1,'studio','active','Fixture','{}','forbidden');")" "forbidden"
ok "unknown config keys rejected" "$(q "$(as_owner $OWNER) select public.os_configure_project('$ORG','30000000-0000-0000-0000-000000000001',1,'studio','active','Fixture','{\"unknown\":\"x\"}','invalid');")" "os_project_config_shape"
ok "profile change journal exists" "$(q "select count(*) from os_plan_changes where entity_id='30000000-0000-0000-0000-000000000001' and reason='qualification fixture'")" "1"
ok "configured project can be created atomically" "$(q "$(as_owner $OWNER) insert into public.os_projects(org_id,title,outcome,project_kind,project_state,client_label,project_config) values ('$ORG','Fixture Studio','Delivery','studio','active','Client fixture','{\"services\":\"App\"}') returning profile_revision; " | tail -1)" "1"

echo "Mandates and project results"
PRJ=30000000-0000-0000-0000-000000000001
SOP=$(q "$(as_owner $OWNER) insert into public.os_sops(org_id,title,pole,version,steps) values ('$ORG','TST-003 — Fixture execution','Studio',3,'Verify evidence') returning id;" | tail -1)
PB=$(q "$(as_owner $OWNER) insert into public.os_sops(org_id,title,pole,version,steps) values ('$ORG','PB-10 — Fixture [RC2]','Core',2,'1. TST-003 — Fixture execution → preuve : Proof fixture') returning id;" | tail -1)
ok "agent reads SOP steps" "$(api "$TOK" get_sop '{"id":"'$SOP'"}')" "Verify evidence"
MANDATE=$(q "$(as_owner $OWNER) select public.os_create_mandate('$ORG','$PRJ','FIXTURE-001','Fixture mandate','Isolated test','Proof fixture','No external spend','P1','$PB')->>'id';" | tail -1)
ok "mandate visible to connected agent" "$(api "$TOK" list_mandates '{}')" "FIXTURE-001"
RUN=$(q "$(as_owner $OWNER) select public.os_start_mandate('$ORG','$MANDATE');" | tail -1)
ok "real playbook launch" "$RUN" '"missions": 1'
ok "mandate launch retry is idempotent" "$(q "$(as_owner $OWNER) select public.os_start_mandate('$ORG','$MANDATE');" | tail -1)" '"created": false'
ok "mandate cannot close with unvalidated steps" "$(q "$(as_owner $OWNER) select public.os_set_mandate_state('$ORG','$MANDATE','closed','Closure test','proof');")" "mandate_incomplete"
ok "other owner cannot start mandate" "$(q "$(as_owner $OTHER) select public.os_start_mandate('$ORG','$MANDATE');")" "forbidden"
SOURCE=$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','google_ads','fixture-account','Fixture ads','declared','','Register fixture')->>'id';" | tail -1)
METRIC='{"project_id":"'$PRJ'","source_id":"'$SOURCE'","mandate_id":"'$MANDATE'","kind":"performance","title":"Fixture campaign","body":"Isolated read","evidence_ref":"fixture:query","period_start":"2026-12-10","period_end":"2026-12-10","metrics":{"clicks":{"value":3,"unit":"count"},"revenue":{"value":null,"unit":"EUR"}},"reason":"Test fixture"}'
ok "unconfirmed source refuses performance" "$(api "$TOK" record_project_activity "$METRIC" "'perf-1'")" "source_unverified"
ok "source confirmation requires evidence" "$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','google_ads','fixture-account','Fixture ads','verified','','Verify fixture');")" "evidence_required"
ok "owner confirms exact source" "$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','google_ads','fixture-account','Fixture ads','verified','fixture:account proof','Verify fixture');" | tail -1)" '"state": "verified"'
ok "performance requires request key" "$(api "$TOK" record_project_activity "$METRIC")" "invalid_request_id"
ok "agent records performance" "$(api "$TOK" record_project_activity "$METRIC" "'perf-1'")" '"value": 3'
ok "missing revenue stays null" "$(api "$TOK" get_project_operations '{"id":"'$PRJ'"}')" '"value": null'
ok "performance retry has no duplicate" "$(api "$TOK" record_project_activity "$METRIC" "'perf-1'")" '"replayed": true'
ok "one performance stored" "$(q "select count(*) from os_project_activity where project_id='$PRJ'")" "1"
ok "performance attributed to agent" "$(q "select recorded_by from os_project_activity where project_id='$PRJ'")" "$AGENT_USER"
ok "owner reads the native result" "$(q "$(as_owner $OWNER) select title from os_project_activity where project_id='$PRJ';" | tail -1)" "Fixture campaign"
ok "other organization cannot see results" "$(q "$(as_owner $OTHER) select count(*) from os_project_activity;" | tail -1)" "0"
ok "cross-organization project operations refused" "$(api "$TOK" get_project_operations '{"id":"30000000-0000-0000-0000-000000000002"}')" "project_not_found"
ok "cross-organization performance refused" "$(api "$TOK" record_project_activity '{"project_id":"30000000-0000-0000-0000-000000000002","kind":"analysis","title":"x","body":"x","evidence_ref":"fixture","reason":"Test fixture"}' "'bad-perf'")" "project_not_found"
ok "revoked source cannot accept new results" "$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','google_ads','fixture-account','Fixture ads','revoked','fixture:revoked','Revoke fixture');" | tail -1)" '"state": "revoked"'
ok "revoked source rejected" "$(api "$TOK" record_project_activity "$METRIC" "'perf-2'")" "source_not_found"

echo "Native project tracking"
WS1=51000000-0000-0000-0000-000000000001
WS2=51000000-0000-0000-0000-000000000002
CAMP1=52000000-0000-0000-0000-000000000001
CAMP2=52000000-0000-0000-0000-000000000002
REQ1=53000000-0000-0000-0000-000000000001
REQ2=53000000-0000-0000-0000-000000000002
q "$(as_owner $OWNER) insert into public.workspaces(id,name,created_by) values ('$WS1','Fixture A','$OWNER'); insert into public.campaigns(id,workspace_id,name,created_by) values ('$CAMP1','$WS1','Fixture campaign A','$OWNER');" >/dev/null || exit 1
q "$(as_owner $OTHER) insert into public.workspaces(id,name,created_by) values ('$WS2','Fixture B','$OTHER'); insert into public.campaigns(id,workspace_id,name,created_by) values ('$CAMP2','$WS2','Fixture campaign B','$OTHER');" >/dev/null || exit 1
TSRC=$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','axium_workspace','$WS1','Workspace A','verified','fixture:ownership','Fixture confirmation')->>'id';" | tail -1)
BAD_SRC=$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','axium_workspace','$WS2','Workspace B','verified','fixture:wrong account','Fixture rejection')->>'id';" | tail -1)
ok "only owned workspace is selectable" "$(q "$(as_owner $OWNER) select public.os_list_project_tracking('$ORG','$PRJ');" | tail -1)" "Workspace A"
ok "foreign workspace excluded" "$(q "$(as_owner $OWNER) select case when public.os_list_project_tracking('$ORG','$PRJ')::text like '%$WS2%' then 'FAIL' else 'PASS' end;" | tail -1)" "PASS"
make_link(){ q "$(as_owner $OWNER) select public.os_create_project_tracking('$ORG','$PRJ','$1','$2','$3','Fixture link','$4','google','cpc','fixture','v1');"; }
ok "foreign campaign rejected" "$(make_link "$TSRC" "$CAMP2" "$REQ2" "https://example.com/landing")" "campaign_not_found"
ok "foreign workspace rejected despite declared confirmation" "$(make_link "$BAD_SRC" "$CAMP2" "$REQ2" "https://example.com/landing")" "forbidden"
ok "unsafe protocol refused in native database creation" "$(make_link "$TSRC" "$CAMP1" "$REQ2" "javascript:alert(1)")" "invalid_destination"
LINK=$(make_link "$TSRC" "$CAMP1" "$REQ1" "https://example.com/landing")
LINK_ID=$(q "select link_id from public.os_project_tracking_links where request_id='$REQ1'")
CODE=$(q "select code from public.links where id='$LINK_ID'")
ok "native link is created with tracking code" "$LINK" '"code":'
ok "native link creation is idempotent" "$(make_link "$TSRC" "$CAMP1" "$REQ1" "https://example.com/landing")" "$LINK_ID"
ok "retry leaves exactly one binding" "$(q "select count(*) from public.os_project_tracking_links where request_id='$REQ1'")" "1"
ok "other owner cannot read project tracking" "$(q "$(as_owner $OTHER) select public.os_list_project_tracking('$ORG','$PRJ');")" "forbidden"
ok "other owner cannot access underlying link" "$(q "$(as_owner $OTHER) select count(*) from public.links where id='$LINK_ID';" | tail -1)" "0"
ok "workspace binding cannot be changed in legacy table" "$(q "$(as_owner $OWNER) update public.links set workspace_id='$WS2' where id='$LINK_ID';")" "row-level security"
q "set role service_role; insert into public.clicks(link_id,workspace_id) values ('$LINK_ID','$WS1'); insert into public.events(workspace_id,link_id,name) values ('$WS1','$LINK_ID','lead_created');" >/dev/null || exit 1
ok "native readback sees recorded click" "$(q "$(as_owner $OWNER) select public.os_list_project_tracking('$ORG','$PRJ');" | tail -1)" '"clicks": 1'
ok "native readback sees declared lead event" "$(q "$(as_owner $OWNER) select public.os_list_project_tracking('$ORG','$PRJ');" | tail -1)" '"lead_events": 1'
ok "other owner cannot modify tracked link" "$(q "$(as_owner $OTHER) select public.os_update_project_tracking('$ORG','$PRJ','$LINK_ID','changed','https://example.com/other','google','cpc','fixture',null,'Fixture reason');")" "forbidden"
ok "owner updates destination and UTM" "$(q "$(as_owner $OWNER) select public.os_update_project_tracking('$ORG','$PRJ','$LINK_ID','Updated','https://example.com/other','meta','paid_social','updated',null,'Fixture update');" | tail -1)" "https://example.com/other"
ok "stable code preserves printed QR" "$(q "select code from public.links where id='$LINK_ID'")" "$CODE"
ok "historical click preserved" "$(q "select count(*) from public.clicks where link_id='$LINK_ID'")" "1"
ok "linked tracking history cannot be deleted by legacy UI" "$(q "$(as_owner $OWNER) delete from public.links where id='$LINK_ID';")" "foreign key constraint"
ok "source revocation prevents new native links" "$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$PRJ','axium_workspace','$WS1','Workspace A','revoked','fixture:revoked','Fixture revocation');" | tail -1)" '"state": "revoked"'
ok "revoked source cannot create tracking" "$(make_link "$TSRC" "$CAMP1" "$REQ2" "https://example.com/new")" "source_unverified"

echo "Structured contract and finance"
COMPANY=$(q "$(as_owner $OWNER) select public.biiz_create_company('Fixture enterprise',array[]::text[]);" | tail -1)
FOREIGN_COMPANY=$(q "$(as_owner $OTHER) select public.biiz_create_company('Other enterprise',array[]::text[]);" | tail -1)
CONTRACT=61000000-0000-0000-0000-000000000001
DRAFT=61000000-0000-0000-0000-000000000002
CONTRACT_JSON='{"company_id":"'$COMPANY'","reference":"FIX-CONTRACT","title":"Fixture contract","state":"signed","signed_on":"2026-12-10","currency":"EUR","fixed_fee_cents":190000,"recurring_fee_cents":4500,"recurrence_months":1,"commission_bps":500,"commission_basis":"Net fixture basis","commitments":"Fixture deliverable","evidence_ref":"fixture:signature"}'
save_contract(){ q "$(as_owner $OWNER) select public.os_save_contract('$ORG','$PRJ','$1',$2,'$3'::jsonb,'Fixture reason');"; }
ok "foreign company cannot be associated" "$(save_contract "$DRAFT" 0 "${CONTRACT_JSON/$COMPANY/$FOREIGN_COMPANY}")" "company_not_authorized"
ok "signature evidence is required" "$(save_contract "$DRAFT" 0 "${CONTRACT_JSON/fixture:signature/}")" "check constraint"
ok "structured signed contract stored" "$(save_contract "$CONTRACT" 0 "$CONTRACT_JSON")" '"commission_bps": 500'
ok "another owner cannot read finance" "$(q "$(as_owner $OTHER) select public.os_list_project_finance('$ORG','$PRJ');")" "forbidden"
ok "raw contracts table is not directly readable" "$(q "$(as_owner $OWNER) select count(*) from public.os_contracts;")" "permission denied"
ok "stale contract update rejected" "$(save_contract "$CONTRACT" 0 "$CONTRACT_JSON")" "contract_conflict"
ok "contract revision updated" "$(save_contract "$CONTRACT" 1 "$CONTRACT_JSON")" '"revision": 2'
finance(){ q "$(as_owner $OWNER) select public.os_record_project_finance('$ORG','$PRJ','$1','$2','$3'::jsonb);"; }
FREQ1=62000000-0000-0000-0000-000000000001
FREQ2=62000000-0000-0000-0000-000000000002
FREQ3=62000000-0000-0000-0000-000000000003
FREQ4=62000000-0000-0000-0000-000000000004
FREQ5=62000000-0000-0000-0000-000000000005
RECEIVABLE_JSON='{"contract_id":"'$CONTRACT'","label":"Fixture installment","amount_cents":100000,"due_on":"2026-12-31","evidence_ref":"fixture:installment"}'
ok "contract receivable written to existing ledger" "$(finance "$FREQ1" receivable "$RECEIVABLE_JSON")" '"amount_cents": 100000'
RECEIVABLE=$(q "select receivable_id from public.os_contract_receivables where contract_id='$CONTRACT'")
ok "finance retry returns same record" "$(finance "$FREQ1" receivable "$RECEIVABLE_JSON")" "$RECEIVABLE"
ok "no duplicate receivable" "$(q "select count(*) from public.os_contract_receivables where contract_id='$CONTRACT'")" "1"
ok "idempotency key cannot silently change amount" "$(finance "$FREQ1" receivable "${RECEIVABLE_JSON/100000/90000}")" "invalid_request_id"
RECEIPT_JSON='{"receivable_id":"'$RECEIVABLE'","amount_cents":25000,"received_on":"2026-12-11","evidence_ref":"fixture:receipt"}'
ok "receipt uses the existing receipt ledger" "$(finance "$FREQ2" receipt "$RECEIPT_JSON")" '"amount_cents": 25000'
ok "existing trigger prevents overpayment" "$(finance "$FREQ3" receipt "${RECEIPT_JSON/25000/90000}")" "amount exceeds outstanding balance"
ok "record verified expense" "$(finance "$FREQ3" expense '{"amount_cents":10000,"incurred_on":"2026-12-11","category":"fixture","label":"Fixture expense","state":"verified","evidence_ref":"fixture:expense"}')" '"state": "verified"'
COMM_JSON='{"contract_id":"'$CONTRACT'","amount_cents":1000000,"period_start":"2026-12-01","period_end":"2026-12-31","evidence_ref":"fixture:base"}'
ok "exact commission calculated at contract rate" "$(finance "$FREQ4" commission "$COMM_JSON")" '"amount_cents": 50000'
ok "same commission period and evidence cannot be duplicated" "$(finance "$FREQ5" commission "$COMM_JSON")" "unique constraint"
ok "commission does not automatically create a receivable" "$(q "select count(*) from public.os_contract_receivables where contract_id='$CONTRACT'")" "1"
ok "native finance readback uses existing receipt amount" "$(q "$(as_owner $OWNER) select public.os_list_project_finance('$ORG','$PRJ');" | tail -1)" '"received_cents": 25000'
ok "agent reads structured signed contract" "$(api "$TOK" get_project_finance '{"id":"'$PRJ'"}')" "FIX-CONTRACT"
ok "agent reads exact calculated commission" "$(api "$TOK" get_project_finance '{"id":"'$PRJ'"}')" '"amount_cents": 50000'
ok "agent cannot read other organization finance" "$(api "$TOK" get_project_finance '{"id":"30000000-0000-0000-0000-000000000002"}')" "project_not_found"
ok "agent finance response excludes unrelated company list" "$( [[ "$(api "$TOK" get_project_finance '{"id":"'$PRJ'"}')" == *'"companies"'* ]] && echo leak || echo clean)" "clean"
ok "agent cannot invoke financial mutation as an API action" "$(api "$TOK" record_project_finance '{}')" "unknown_action"
ok "finance operation is audit attributed to owner" "$(q "select actor_id from public.os_plan_changes where entity='finance_commission'")" "$OWNER"

echo "Native Studio dossier and release qualification"
STP=$(q "$(as_owner $OWNER) insert into public.os_projects(org_id,title,outcome,project_kind,project_state,client_label) values ('$ORG','Fixture Studio Native','Fixture release','studio','active','Fixture') returning id;" | tail -1)
[[ "$STP" =~ ^[0-9a-f-]{36}$ ]] || { echo "Studio fixture creation failed: $STP"; exit 1; }
STSRC=$(q "$(as_owner $OWNER) select public.os_save_project_source('$ORG','$STP','github','fixture/repo','Repository fixture','verified','fixture:repository','Fixture source')->>'id';" | tail -1)
STPB=$(q "$(as_owner $OWNER) insert into public.os_sops(org_id,title,pole,version,steps) values ('$ORG','PB-01 — Fixture Studio [RC2]','Core',2,'1. TST-003 — Fixture execution → preuve : Proof fixture') returning id;" | tail -1)
STMAND=$(q "$(as_owner $OWNER) select public.os_create_mandate('$ORG','$STP','FIX-STUDIO-001','Studio mandate','Fixture','Proof','No external action','P1','$STPB')->>'id';" | tail -1)
STDATA='{"requirements":"Fixture","benchmark":"Fixture","architecture":"Fixture","design_system":"Fixture","backlog":"Fixture","environments":"Fixture","documentation":"Fixture","maintenance":"Fixture"}'
STSHA=0123456789abcdef0123456789abcdef01234567
studio_save(){ q "$(as_owner $OWNER) select public.os_save_project_studio('$ORG','$STP',$1,'webapp','Fixture brief','recette','$STDATA'::jsonb,'$STSRC','$STMAND','$STSHA','https://example.com/fixture','fixture:deploy','Fixture revision');"; }
ok "native Studio dossier created on existing project" "$(studio_save 0)" '"studio_revision": 1'
ok "native Studio duplicate save requires current revision" "$(studio_save 0)" "studio_conflict"
ok "agent reads native dossier and candidate SHA" "$(api "$TOK" get_project_studio '{"id":"'$STP'"}')" "$STSHA"
ok "agent cannot read Studio across organizations" "$(api "$TOK" get_project_studio '{"id":"30000000-0000-0000-0000-000000000002"}')" "project_not_found"
ok "other owner denied Studio read" "$(q "$(as_owner $OTHER) select public.os_get_project_studio('$ORG','$STP');")" "forbidden"
ok "legacy direct write cannot qualify native dossier" "$(q "$(as_owner $OWNER) update public.os_builds set stage='en_ligne' where project_id='$STP' and native_mode; select stage from public.os_builds where project_id='$STP' and native_mode;" | tail -1)" "recette"
ok "native qualification blocked without Playbook execution" "$(q "$(as_owner $OWNER) select public.os_qualify_project_studio('$ORG','$STP',1,'Fixture gate');")" "mandate_incomplete"
STRUN=$(q "$(as_owner $OWNER) select public.os_start_mandate('$ORG','$STMAND')->'run'->>'run_id';" | tail -1)
STTASK=$(q "select task_id from public.os_playbook_run_steps where run_id='$STRUN'")
q "$(as_owner $OWNER) update public.os_tasks set status='submitted',evidence='fixture:proof',checked_steps=array[1] where id='$STTASK'; update public.os_tasks set status='done' where id='$STTASK';" >/dev/null || exit 1
ok "qualification blocked without six tests" "$(q "$(as_owner $OWNER) select public.os_qualify_project_studio('$ORG','$STP',1,'Fixture gate');")" "studio_incomplete"
stcheck(){ q "$(as_owner $OWNER) select public.os_record_studio_check('$ORG','$STP',$1,'$2','$3','$4','Fixture expected','Fixture actual','fixture:proof','2027-01-01T10:00:00Z');"; }
STREQ=55000000-0000-0000-0000-000000000001
ok "record evidence-bearing acceptance test" "$(stcheck 1 "$STREQ" functional PASS)" '"status": "PASS"'
ok "recording same test is idempotent" "$(stcheck 1 "$STREQ" functional PASS)" '"status": "PASS"'
ok "conflicting retry is rejected" "$(stcheck 1 "$STREQ" functional FAIL)" "invalid_request_id"
for criterion in security migration deployment rollback operations; do
 RID=$(q "select gen_random_uuid()")
 ok "record $criterion acceptance proof" "$(stcheck 1 "$RID" "$criterion" PASS)" '"status": "PASS"'
done
ok "native qualification with proof and completed Playbook" "$(q "$(as_owner $OWNER) select public.os_qualify_project_studio('$ORG','$STP',1,'Fixture independent review');")" '"stage": "en_ligne"'
ok "agent readback includes qualified state" "$(api "$TOK" get_project_studio '{"id":"'$STP'"}')" '"stage": "en_ligne"'
RID=$(q "select gen_random_uuid()")
ok "new failure is recorded after qualification" "$(stcheck 1 "$RID" functional FAIL)" '"status": "FAIL"'
ok "failure revokes the release qualification" "$(q "$(as_owner $OWNER) select public.os_get_project_studio('$ORG','$STP')->'dossier'->>'stage';" | tail -1)" "recette"
ok "failed latest check blocks requalification" "$(q "$(as_owner $OWNER) select public.os_qualify_project_studio('$ORG','$STP',1,'Fixture gate');")" "studio_incomplete"
ok "next revision resets current qualification" "$(studio_save 1)" '"studio_revision": 2'
ok "old evidence retained, current checks empty" "$(q "$(as_owner $OWNER) select case when jsonb_array_length(public.os_get_project_studio('$ORG','$STP')->'current_checks')=0 and jsonb_array_length(public.os_get_project_studio('$ORG','$STP')->'checks')=7 then 'STUDIO_OK' else 'STUDIO_BAD' end;" | tail -1)" "STUDIO_OK"
ok "stale test cannot attach to new candidate" "$(stcheck 1 "$STREQ" functional PASS)" "studio_conflict"
ok "agent cannot attest release" "$(api "$TOK" qualify_project_studio '{}')" "unknown_action"

echo "Persistent playbook execution controls"
RUN2=$(q "$(as_owner $OWNER) select public.os_launch_playbook('$ORG','$STPB','FIX-CORE-001','$STP','P1')->>'run_id';" | tail -1)
TASK2=$(q "select task_id from public.os_playbook_run_steps where run_id='$RUN2'")
[[ "$TASK2" =~ ^[0-9a-f-]{36}$ ]] || { echo "Run fixture failed"; exit 1; }
ok "playbook snapshot preserves official version" "$(api "$TOK" get_playbook_run '{"id":"'$RUN2'"}')" '"version": 2'
ok "SOP version preserved at launch" "$(api "$TOK" get_playbook_run '{"id":"'$RUN2'"}')" '"version": 3'
ok "owner pauses the actual run" "$(q "$(as_owner $OWNER) select public.os_set_run_state('$ORG','$RUN2','paused','Fixture pause');")" '"control_state": "paused"'
ok "paused mission cannot advance" "$(q "$(as_owner $OWNER) update public.os_tasks set status='doing' where id='$TASK2';")" "run_paused"
ok "foreign organization cannot control run" "$(q "$(as_owner $OTHER) select public.os_set_run_state('$ORG','$RUN2','active','Fixture unauthorized');")" "forbidden"
ok "foreign organization cannot read run" "$(q "$(as_owner $OTHER) select public.os_get_playbook_run('$ORG','$RUN2');")" "forbidden"
ok "resume restores execution control" "$(q "$(as_owner $OWNER) select public.os_set_run_state('$ORG','$RUN2','active','Fixture resume');")" '"control_state": "active"'
ok "unassigned agent cannot progress a run" "$(api "$TOK" set_mission_status '{"id":"'$TASK2'","status":"doing","reason":"Fixture unauthorized"}')" "executor_not_assigned"
AGID=$(q "select id from public.os_agents where org_id='$ORG' and name='DG IA'")
ok "explicit machine assignment retained" "$(q "$(as_owner $OWNER) select public.os_assign_run_executor('$ORG','$RUN2',1,'agent','$AGID','Fixture assignment');")" '"executor_kind": "agent"'
ok "assigned agent can start mission" "$(api "$TOK" set_mission_status '{"id":"'$TASK2'","status":"doing","reason":"Fixture start"}')" '"status": "doing"'
ok "assigned agent can submit evidence and steps" "$(api "$TOK" set_mission_status '{"id":"'$TASK2'","status":"submitted","evidence":"fixture:executed","checked_steps":[1],"reason":"Fixture submission"}')" '"status": "submitted"'
RQ=$(q "select gen_random_uuid()")
review_run(){ q "$(as_owner $OWNER) select public.os_record_sop_review('$ORG','$RUN2',1,'$RQ','PASS','Fixture operations','Fixture result','fixture:proof','','',null);"; }
ok "cannot qualify before human task validation" "$(review_run)" "qualification_incomplete"
q "$(as_owner $OWNER) update public.os_tasks set status='done' where id='$TASK2';" >/dev/null || exit 1
ok "owner qualifies completed frozen SOP" "$(review_run)" '"outcome": "PASS"'
ok "qualification retry is idempotent" "$(review_run)" '"outcome": "PASS"'
ok "actual execution proof accessible to agent" "$(api "$TOK" get_playbook_run '{"id":"'$RUN2'"}')" "Fixture operations"
ok "unknown cost remains null" "$(api "$TOK" get_playbook_run '{"id":"'$RUN2'"}')" '"cost_cents": null'
ok "agent cannot qualify SOP directly" "$(api "$TOK" record_sop_review '{}')" "unknown_action"
ok "owner task context exposes frozen SOP" "$(q "$(as_owner $OWNER) select sop_snapshot->>'steps' from public.os_run_task_context('$ORG') where task_id='$TASK2';" | tail -1)" "Verify evidence"

echo "Missions"
ok "list missions (open only by default)" "$(api "$TOK" list_missions '{}')" "Finaliser livrable BKS"
ok "done missions hidden by default" "$( [[ "$(api "$TOK" list_missions '{}')" == *"Le Gabz"* ]] && echo shown || echo hidden)" "hidden"
ok "write without reason refused" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000001","priority":"P1"}')" "reason_required"
R=$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000001","expected":"Livrable signé et recetté","reason":"Priorités DG 10/12"}' "'req-1'")
ok "update mission via os_replan_task" "$R" "Livrable signé et recetté"
ok "plan change attributed to the agent, not the owner" "$(q "select actor_id from os_plan_changes where entity_id='40000000-0000-0000-0000-000000000001' order by created_at desc limit 1")" "$AGENT_USER"
ok "journal holds before/after and reason" "$(q "select reason, before->>'expected', after->>'expected' from os_agent_journal where request_id='req-1'")" "Priorités DG 10/12|Livrable signé|Livrable signé et recetté"
ok "same request id replays, no second write" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000001","expected":"autre","reason":"replay"}' "'req-1'")" '"replayed": true'
ok "replay wrote nothing" "$(q "select expected from os_tasks where id='40000000-0000-0000-0000-000000000001'")" "Livrable signé et recetté"
ok "no-op update reports changed=false" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000001","priority":"P0","reason":"confirmer P0"}')" '"changed": false'
ok "validated due date protected" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000001","due_on":"2027-01-10","reason":"glisser"}')" "due_change_needs_confirmation"
ok "due date changes with explicit confirmation" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000001","due_on":"2026-12-22","confirm_due_change":true,"reason":"arbitrage DG"}')" '"due_on": "2026-12-22"'
ok "done mission cannot be edited" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000002","priority":"P1","reason":"x de test"}')" "mission_closed"
ok "done mission cannot be reopened" "$(api "$TOK" set_mission_status '{"id":"40000000-0000-0000-0000-000000000002","status":"todo","evidence":"","reason":"rouvrir"}')" "mission_closed"
ok "cross-org mission invisible" "$(api "$TOK" get_mission '{"id":"40000000-0000-0000-0000-000000000009"}')" "mission_not_found"
ok "cross-org update refused" "$(api "$TOK" update_mission '{"id":"40000000-0000-0000-0000-000000000009","priority":"P0","reason":"attaque"}')" "mission_not_found"
ok "duplicate title returns existing mission" "$(api "$TOK" create_mission '{"title":"finaliser livrable bks ","expected":"x","reason":"doublon"}')" '"duplicate": true'
ok "duplicate of a done mission is not recreated" "$(api "$TOK" create_mission '{"title":"Clôturer transfert Le Gabz","expected":"x","reason":"doublon"}')" '"status": "done"'
NEW=$(api "$TOK" create_mission '{"title":"Préparer mise en ligne BKS","expected":"Site en production","priority":"P0","project_id":"30000000-0000-0000-0000-000000000001","reason":"P0 DG"}' "'req-2'")
ok "create mission (default assignee = owner)" "$NEW" "\"assignee_id\": \"$OWNER\""
ok "creation audited in os_audit as the agent" "$(q "select actor_id from os_audit a join os_tasks t on t.id=a.task_id where t.title='Préparer mise en ligne BKS'")" "$AGENT_USER"
ok "assign to a member" "$(api "$TOK" create_mission '{"title":"Brief commercial BKS","expected":"Script","assignee_id":"00000000-0000-0000-0000-00000000000c","reason":"délégation"}')" '"assignee_id": "00000000-0000-0000-0000-00000000000c"'
ok "assign to a stranger refused" "$(api "$TOK" create_mission '{"title":"X1","expected":"x","assignee_id":"'$OTHER'","reason":"test refus"}')" "assignee_not_member"
ok "assign to an agent refused" "$(api "$TOK" create_mission '{"title":"X2","expected":"x","assignee_id":"'$AGENT_USER'","reason":"test refus"}')" "assignee_is_agent"
ok "project from another org refused" "$(api "$TOK" create_mission '{"title":"X3","expected":"x","project_id":"30000000-0000-0000-0000-000000000002","reason":"test refus"}')" "violates foreign key"
ok "start a mission" "$(api "$TOK" set_mission_status '{"id":"40000000-0000-0000-0000-000000000001","status":"doing","reason":"démarrage"}')" '"status": "doing"'
ok "submit needs evidence (trigger rules kept)" "$(api "$TOK" set_mission_status '{"id":"40000000-0000-0000-0000-000000000001","status":"submitted","reason":"fini"}')" "invalid task transition"
ok "submit with evidence" "$(api "$TOK" set_mission_status '{"id":"40000000-0000-0000-0000-000000000001","status":"submitted","evidence":"https://bks.example/recette","reason":"fini"}')" '"status": "submitted"'
ok "validate needs the validate scope" "$(api "$TOK" set_mission_status '{"id":"40000000-0000-0000-0000-000000000001","status":"done","reason":"validé"}')" "agent_scope_missing:validate"
ok "get_mission shows history" "$(api "$TOK" get_mission '{"id":"40000000-0000-0000-0000-000000000001"}')" '"to": "submitted"'

echo "Plan, decisions, reports"
ok "update project logs os_plan_changes" "$(api "$TOK" update_project '{"id":"30000000-0000-0000-0000-000000000001","outcome":"Produit en ligne + machine commerciale","reason":"P0 DG"}')" "machine commerciale"
ok "project change attributed to agent" "$(q "select actor_id from os_plan_changes where entity='project' and reason='P0 DG'")" "$AGENT_USER"
ok "update goal via os_replan_goal, due protected" "$(api "$TOK" update_goal '{"id":"20000000-0000-0000-0000-000000000001","due_on":"2027-12-31","reason":"x de test"}')" "due_change_needs_confirmation"
ok "update goal metric" "$(api "$TOK" update_goal '{"id":"20000000-0000-0000-0000-000000000001","metric":"CA 2027 ≥ 500 k€","reason":"chiffrer"}')" "500 k€"
ok "create SOP" "$(api "$TOK" create_sop '{"title":"Lancement produit","pole":"Delivery","steps":"Recette\nMise en ligne","reason":"SOP"}')" '"version": 1'
ok "create SOP again = version 2" "$(api "$TOK" create_sop '{"title":"Lancement produit","steps":"Recette\nMise en ligne\nAnnonce","reason":"SOP v2"}')" '"version": 2'
ok "record decision" "$(api "$TOK" record_decision '{"title":"P0 = BKS, Bassin Renov, Livroum!","rationale":"Priorités DG validées le 10/12"}')" "Priorités DG"
ok "daily report upsert" "$(api "$TOK" upsert_report '{"day":"2026-12-10","title":"Rapport DG","body":"v1"}')" '"body": "v1"'
ok "daily report updated in place" "$(api "$TOK" upsert_report '{"day":"2026-12-10","title":"Rapport DG","body":"v2"}')" '"body": "v2"'
ok "one report per day" "$(q "select count(*) from os_reports")" "1"
ok "owner reads the report" "$(q "$(as_owner $OWNER) select body from os_reports;" | tail -1)" "v2"
ok "morning report written in its own slot" "$(api "$TOK" upsert_report '{"day":"2026-12-10","kind":"sync_morning","body":"sync fixture"}' "'routine-06'")" '"kind": "sync_morning"'
ok "closing report written in its own slot" "$(api "$TOK" upsert_report '{"day":"2026-12-10","kind":"dg_close","body":"close fixture"}' "'routine-20'")" '"kind": "dg_close"'
ok "three daily slots coexist" "$(q "select case when count(*)=3 then 'PASS' else 'FAIL' end from os_reports where org_id='$ORG' and day='2026-12-10'")" "PASS"
ok "briefing is not overwritten" "$(q "select body from os_reports where org_id='$ORG' and day='2026-12-10' and kind='dg_daily'")" "v2"
ok "retry same closing key is replayed" "$(api "$TOK" upsert_report '{"day":"2026-12-10","kind":"dg_close","body":"incorrect replay"}' "'routine-20'")" '"replayed": true'
ok "closing replay keeps original content" "$(q "select body from os_reports where org_id='$ORG' and day='2026-12-10' and kind='dg_close'")" "close fixture"
ok "new closing key updates only closing" "$(api "$TOK" upsert_report '{"day":"2026-12-10","kind":"dg_close","body":"close revised"}' "'routine-20-v2'")" '"body": "close revised"'
ok "morning is preserved after closing update" "$(q "select body from os_reports where org_id='$ORG' and day='2026-12-10' and kind='sync_morning'")" "sync fixture"
ok "unrecognized write kind is rejected" "$(api "$TOK" upsert_report '{"day":"2026-12-10","kind":"invalid","body":"bad"}')" "invalid_report_kind"
ok "unrecognized read kind is rejected" "$(api "$TOK" list_reports '{"kind":"invalid"}')" "invalid_report_kind"
REPORTS=$(api "$TOK" list_reports '{"kind":"dg_daily"}')
ok "readback includes report kind" "$REPORTS" '"kind": "dg_daily"'
ok "filtered readback excludes other slots" "$( [[ "$REPORTS" == *"dg_close"* || "$REPORTS" == *"sync_morning"* ]] && echo leak || echo clean)" "clean"
ok "owner of another org cannot read reports" "$(q "$(as_owner $OTHER) select case when count(*)=0 then 'PASS' else 'FAIL' end from os_reports;" | tail -1)" "PASS"
ok "daily report is attributed to agent" "$(q "select author_id from os_reports where org_id='$ORG' and kind='dg_close'")" "$AGENT_USER"
ok "team scope off by default" "$(api "$TOK" invite_member '{"email":"x@y.fr","display_name":"X","reason":"embauche"}')" "agent_scope_missing:team"
ok "unknown action" "$(api "$TOK" drop_everything '{}')" "unknown_action"
ok "journal readable by agent" "$(api "$TOK" journal '{"limit":5}')" '"action":'
ok "owner reads the journal" "$(q "$(as_owner $OWNER) select count(*)>5 from os_agent_journal;" | tail -1)" "t"
ok "other owner cannot read the journal" "$(q "$(as_owner $OTHER) select count(*) from os_agent_journal;" | tail -1)" "0"

echo "Revocation and rotation"
AID=$(q "select id from os_agents limit 1")
ROT=$(q "$(as_owner $OWNER) select public.os_agent_rotate('$AID')->>'token';" | tail -1)
ok "old token dead after rotation" "$(api "$TOK" context '{}')" "agent_unauthorized"
ok "new token works" "$(api "$ROT" context '{}')" '"name": "Axium"'
ok "agent cannot manage agents" "$(q "set role authenticated; select set_config('request.jwt.claim.sub','$AGENT_USER',false); select public.os_agent_revoke('$AID');")" "forbidden"
q "$(as_owner $OWNER) select public.os_agent_revoke('$AID');" >/dev/null
ok "revoked token refused" "$(api "$ROT" context '{}')" "agent_unauthorized"
ok "revoked agent identity loses owner rights at once" "$(q "set role authenticated; select set_config('request.jwt.claim.sub','$AGENT_USER',false); select public.os_replan_task('$ORG','40000000-0000-0000-0000-000000000001','t','x','P2',null,'$OWNER','forge');")" "forbidden"
ok "data untouched after forged attempt" "$(q "select priority from os_tasks where id='40000000-0000-0000-0000-000000000001'")" "P0"

echo "OAuth connector (ChatGPT / Claude)"
VER=$(openssl rand -hex 32); CH=$(printf %s "$VER" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
CB=https://chatgpt.com/connector_platform_oauth_redirect
ok "registration refuses an unknown redirect host" "$(q "set role anon; select public.oauth_register('evil','{https://evil.example/cb}');")" "invalid_redirect_uri"
ok "registration refuses http on a public host" "$(q "set role anon; select public.oauth_register('x','{http://chatgpt.com/cb}');")" "invalid_redirect_uri"
CID=$(q "set role anon; select public.oauth_register('ChatGPT','{$CB}')->>'client_id';" | tail -1)
ok "ChatGPT registers dynamically (public client)" "$CID" "biiz_oc_"
ok "loopback redirect allowed (Claude Code, MCP inspector)" "$(q "set role anon; select public.oauth_register('Local','{http://localhost:6274/oauth/callback}')->>'client_id';")" "biiz_oc_"
ok "anon cannot approve" "$(q "set role anon; select public.oauth_approve('$CID','$CB','$CH','$ORG','{read}','x');")" "permission denied"
ok "another owner cannot approve for Axium" "$(q "$(as_owner $OTHER) select public.oauth_approve('$CID','$CB','$CH','$ORG','{read}','x');")" "forbidden"
ok "approval refuses a redirect the client did not register" "$(q "$(as_owner $OWNER) select public.oauth_approve('$CID','https://claude.ai/api/mcp/auth_callback','$CH','$ORG','{read}','x');")" "invalid_redirect_uri"
ok "approval refuses unknown scopes" "$(q "$(as_owner $OWNER) select public.oauth_approve('$CID','$CB','$CH','$ORG','{read,admin}','x');")" "invalid_scope"
CODE=$(q "$(as_owner $OWNER) select public.oauth_approve('$CID','$CB','$CH','$ORG','{read,missions,plan,decisions,reports}','DG IA — ChatGPT');" | tail -1)
ok "owner approval returns a one-time code" "$( [[ "$CODE" =~ ^[0-9a-f]{64}$ ]] && echo code || echo "$CODE")" "code"
ok "code stored hashed only" "$(q "select count(*) from os_oauth_codes where code_hash='$CODE'")" "0"
ok "wrong PKCE verifier refused" "$(q "set role anon; select public.oauth_token('$CODE','$(openssl rand -hex 32)','$CID','$CB');")" "invalid_grant"
ok "wrong client refused" "$(q "set role anon; select public.oauth_token('$CODE','$VER','biiz_oc_other','$CB');")" "invalid_grant"
ok "wrong redirect refused" "$(q "set role anon; select public.oauth_token('$CODE','$VER','$CID','https://chatgpt.com/other');")" "invalid_grant"
AT=$(q "set role anon; select public.oauth_token('$CODE','$VER','$CID','$CB')->>'access_token';" | tail -1)
ok "exchange issues an agent token" "$AT" "biiz_ag_"
ok "code cannot be replayed" "$(q "set role anon; select public.oauth_token('$CODE','$VER','$CID','$CB');")" "invalid_grant"
ok "OAuth token works on the same gateway" "$(api "$AT" context '{}')" '"name": "DG IA — ChatGPT"'
ok "OAuth agent writes under its own identity" "$(api "$AT" record_decision '{"title":"Test connecteur","rationale":"Connexion OAuth vérifiée"}')" '"ok": true'
OAG=$(q "select user_id from os_agents where oauth_client_id='$CID' and revoked_at is null")
ok "journal attributes the write to the connector agent" "$(q "select actor_id from os_agent_journal where action='record_decision' order by id desc limit 1")" "$OAG"
ok "OAuth agent cannot validate (scope not granted)" "$(api "$AT" set_mission_status '{"id":"40000000-0000-0000-0000-000000000001","status":"done","reason":"valider"}')" "agent_scope_missing:validate"
VER2=$(openssl rand -hex 32); CH2=$(printf %s "$VER2" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
CODE2=$(q "$(as_owner $OWNER) select public.oauth_approve('$CID','$CB','$CH2','$ORG','{read}','DG IA — ChatGPT');" | tail -1)
AT2=$(q "set role anon; select public.oauth_token('$CODE2','$VER2','$CID','$CB')->>'access_token';" | tail -1)
ok "reconnecting revokes the previous connector token" "$(api "$AT" context '{}')" "agent_unauthorized"
ok "new connector token works" "$(api "$AT2" context '{}')" '"ok": true'
ok "read-only connector cannot record performance" "$(api "$AT2" record_project_activity '{}' "'read-only-test'")" "agent_scope_missing:reports"
ok "read-only connector cannot publish a report" "$(api "$AT2" upsert_report '{"kind":"dg_close","body":"not allowed"}')" "agent_scope_missing:reports"
ok "only one live agent per connector and org" "$(q "select count(*) from os_agents where oauth_client_id='$CID' and revoked_at is null")" "1"
VER3=$(openssl rand -hex 32); CH3=$(printf %s "$VER3" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
CODE3=$(q "$(as_owner $OWNER) select public.oauth_approve('$CID','$CB','$CH3','$ORG','{read}','x');" | tail -1)
q "update os_oauth_codes set expires_at=now()-interval '1 minute' where code_hash=encode(extensions.digest('$CODE3','sha256'),'hex')" >/dev/null
ok "expired code refused (valid PKCE)" "$(q "set role anon; select public.oauth_token('$CODE3','$VER3','$CID','$CB');")" "invalid_grant"
ok "users cannot read OAuth tables" "$(q "$(as_owner $OWNER) select count(*) from os_oauth_codes;")" "permission denied"
OAID=$(q "select id from os_agents where oauth_client_id='$CID' and revoked_at is null")
q "$(as_owner $OWNER) select public.os_agent_revoke('$OAID');" >/dev/null
ok "owner revokes the connector in BizOS" "$(api "$AT2" context '{}')" "agent_unauthorized"

echo "Human flows unchanged"
ok "owner still creates a mission" "$(q "$(as_owner $OWNER) insert into os_tasks(org_id,assignee_id,title,pole,expected) values ('$ORG','$OWNER','Owner task','DG','x') returning title;" | tail -1)" "Owner task"
ok "member still updates own mission" "$(q "select set_config('request.jwt.claim.sub','$OWNER',false); insert into os_tasks(id,org_id,assignee_id,title,pole,expected) values ('40000000-0000-0000-0000-0000000000aa','$ORG','00000000-0000-0000-0000-00000000000c','Mem','DG','x'); set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false); update os_tasks set status='doing' where id='40000000-0000-0000-0000-0000000000aa' returning status;" | tail -1)" "doing"
ok "no identity still refused (authentication required)" "$(q "set role authenticated; select public.os_replan_task('$ORG','40000000-0000-0000-0000-0000000000aa','t','x','P2',null,'$OWNER','sans identité');")" "forbidden"
ok "raw SQL without identity still refused" "$(q "update os_tasks set status='doing' where id='40000000-0000-0000-0000-0000000000aa';")" "authentication required"

echo "Migration 0015 history reconciliation"
# Disposable fixture models manually installed 0015 with a ledger stopping at 0014.
q "create table storage.buckets(id text primary key,name text not null,public boolean not null,file_size_limit bigint,allowed_mime_types text[]); create schema drizzle; create table drizzle.__drizzle_migrations(id serial primary key,hash text not null,created_at bigint);" >/dev/null || exit 1
$P -f drizzle/migrations/0015_os_procedure_pdfs.sql >/dev/null || exit 1
BASELINE=$(python3 - <<'PY'
import hashlib,json,pathlib
root=pathlib.Path("drizzle/migrations")
entries=json.loads((root/"meta/_journal.json").read_text())["entries"]
print(json.dumps([{"created_at":e["when"],"hash":hashlib.sha256((root/(e["tag"]+".sql")).read_bytes()).hexdigest()} for e in entries if e["idx"]<15],separators=(",",":")))
PY
)
q "insert into drizzle.__drizzle_migrations(hash,created_at) select hash,created_at from jsonb_to_recordset('$BASELINE'::jsonb) as x(created_at bigint,hash text);" >/dev/null || exit 1
reconcile(){ PGDATABASE="$DB" PGUSER=postgres bash scripts/axium-reconcile-0015.sh "$@" 2>&1; }
ok "drift preflight proves exact installed migration" "$(reconcile --check)" "READY_0015_EXACT_EFFECTS"
ok "dry run never changes ledger" "$(q "select count(*) from drizzle.__drizzle_migrations")" "15"
ok "apply requires backup reference and explicit acknowledgement" "$(AXIUM_RECONCILE_ACK= AXIUM_BACKUP_REF= reconcile --apply)" "Refused"
ok "explicit fixture-only apply records missing migration" "$(AXIUM_RECONCILE_ACK=0015 AXIUM_BACKUP_REF=disposable-ci-fixture reconcile --apply)" "READY_0015_EXACT_EFFECTS"
ok "history contains exactly one new row" "$(q "select count(*) from drizzle.__drizzle_migrations")" "16"
ok "reconciliation is idempotent" "$(AXIUM_RECONCILE_ACK=0015 AXIUM_BACKUP_REF=disposable-ci-fixture reconcile --apply)" "ALREADY_RECORDED"
ok "repeat leaves exactly 16 entries" "$(q "select count(*) from drizzle.__drizzle_migrations")" "16"
q "alter policy os_procedure_pdf_read on storage.objects using (true);" >/dev/null || exit 1
ok "policy drift prevents reconciliation" "$(reconcile --check)" "procedure SELECT policy differs"
q "drop policy os_procedure_pdf_read on storage.objects; drop policy os_procedure_pdf_insert on storage.objects;" >/dev/null || exit 1
$P -f drizzle/migrations/0015_os_procedure_pdfs.sql >/dev/null || exit 1

echo "Restore procedure"
$P -f drizzle/rollback/0019_0020_agents_down.sql >/dev/null 2>&1 || { echo "  FAIL rollback did not apply"; fail=$((fail+1)); }
ok "is_owner restored byte for byte (production md5)" "$(q "select md5(pg_get_functiondef('os_private.is_owner(uuid)'::regprocedure))")" "b33ec661c654eda92d6e5ace77c507a8"
ok "enforce_task restored byte for byte (production md5)" "$(q "select md5(pg_get_functiondef('os_private.enforce_task()'::regprocedure))")" "db8f5781807036ae379b35561e9dce4b"
ok "no agent entry point left" "$(q "select count(*) from pg_proc where proname in ('agent_api','oauth_token','oauth_register','os_agent_create')")" "0"
ok "agent history kept" "$(q "select count(*) > 0 from os_agent_journal")" "t"
ok "owner still works after rollback" "$(q "select set_config('request.jwt.claim.sub','$OWNER',false); insert into os_tasks(org_id,assignee_id,title,pole,expected) values ('$ORG','$OWNER','Après rollback','DG','x') returning title;" | tail -1)" "Après rollback"
$P -f drizzle/migrations/0019_os_agents.sql >/dev/null 2>&1 && $P -f drizzle/migrations/0020_os_agents_oauth.sql >/dev/null 2>&1
ok "migrations re-apply after rollback" "$(q "select count(*) from pg_proc where proname in ('agent_api','oauth_token')")" "2"

echo; echo "$pass passed, $fail failed"; [[ $fail -eq 0 ]]
