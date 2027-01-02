-- Structured contracts and project accounting on the existing EUR receivables/receipts ledger.
-- This records declarations/evidence; it never creates payments or legal invoices.
create table public.os_contracts (
 id uuid primary key, org_id uuid not null, project_id uuid not null,
 company_id uuid not null references public.biiz_companies(id) on delete restrict,
 reference text not null check(length(btrim(reference)) between 1 and 120),
 title text not null check(length(btrim(title)) between 1 and 200),
 state text not null check(state in ('draft','signed','active','ended','archived')),
 signed_on date, starts_on date, ends_on date,
 currency text not null default 'EUR' check(currency='EUR'),
 fixed_fee_cents bigint check(fixed_fee_cents between 0 and 100000000000),
 recurring_fee_cents bigint check(recurring_fee_cents between 0 and 100000000000),
 recurrence_months integer check(recurrence_months between 1 and 120),
 commission_bps integer check(commission_bps between 0 and 10000),
 commission_basis text not null default '' check(length(commission_basis)<=2000),
 payment_terms text not null default '' check(length(payment_terms)<=4000),
 commitments text not null check(length(btrim(commitments)) between 1 and 10000),
 evidence_ref text not null default '' check(length(evidence_ref)<=2000),
 revision integer not null default 1 check(revision>0),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(org_id,reference),unique(org_id,project_id,id),
 foreign key(org_id,project_id) references public.os_projects(org_id,id),
 check(starts_on is null or ends_on is null or starts_on<=ends_on),
 check(state not in ('signed','active','ended') or (signed_on is not null and length(btrim(evidence_ref))>0)),
 check((recurring_fee_cents is null)=(recurrence_months is null)),
 check(commission_bps is null or length(btrim(commission_basis))>0)
);
create table public.os_contract_receivables (
 org_id uuid not null,project_id uuid not null,contract_id uuid not null,receivable_id uuid primary key,
 evidence_ref text not null check(length(btrim(evidence_ref)) between 1 and 2000),
 foreign key(org_id,project_id,contract_id) references public.os_contracts(org_id,project_id,id),
 foreign key(org_id,receivable_id) references public.os_receivables(org_id,id)
);
create table public.os_project_expenses (
 id uuid primary key default gen_random_uuid(),org_id uuid not null,project_id uuid not null,
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 incurred_on date not null,category text not null check(length(btrim(category)) between 1 and 120),
 label text not null check(length(btrim(label)) between 1 and 200),
 state text not null check(state in ('declared','verified')),
 evidence_ref text not null check(length(btrim(evidence_ref)) between 1 and 2000),
 recorded_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),
 foreign key(org_id,project_id) references public.os_projects(org_id,id)
);
create table public.os_commission_calculations (
 id uuid primary key default gen_random_uuid(),org_id uuid not null,project_id uuid not null,contract_id uuid not null,
 period_start date not null,period_end date not null,base_amount_cents bigint not null check(base_amount_cents between 0 and 100000000000),
 rate_bps integer not null check(rate_bps between 0 and 10000),
 basis text not null check(length(btrim(basis)) between 1 and 2000),
 amount_cents bigint generated always as (round(base_amount_cents::numeric*rate_bps/10000)::bigint) stored,
 evidence_ref text not null check(length(btrim(evidence_ref)) between 1 and 2000),
 recorded_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),
 foreign key(org_id,project_id,contract_id) references public.os_contracts(org_id,project_id,id),
 check(period_start<=period_end),
 unique(org_id,contract_id,period_start,period_end,evidence_ref)
);
create table public.os_finance_operations (
 org_id uuid not null,project_id uuid not null,request_id uuid not null,kind text not null,
 payload jsonb not null,result jsonb not null,created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),primary key(org_id,request_id),
 foreign key(org_id,project_id) references public.os_projects(org_id,id)
);
create index os_contracts_project_idx on public.os_contracts(org_id,project_id);
create index os_contract_receivables_project_idx on public.os_contract_receivables(org_id,project_id);
create index os_project_expenses_project_idx on public.os_project_expenses(org_id,project_id,incurred_on);
create index os_commission_project_idx on public.os_commission_calculations(org_id,project_id,period_end);
do $$declare t text;begin
 foreach t in array array['os_contracts','os_contract_receivables','os_project_expenses','os_commission_calculations','os_finance_operations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end$$;
--> statement-breakpoint
create function public.os_save_contract(_org uuid,_project uuid,_id uuid,_revision integer,_data jsonb,_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare old_c public.os_contracts;c public.os_contracts; company uuid; actual_owner uuid;
begin
 perform os_private.require_human_owner(_org);
 if _id is null or _revision is null or _revision<0 or _data is null or jsonb_typeof(_data)<>'object' or octet_length(_data::text)>26000 or _reason is null or length(btrim(_reason)) not between 3 and 2000 then raise exception 'invalid_args';end if;
 if not exists(select 1 from public.os_projects where org_id=_org and id=_project and project_state<>'archived') then raise exception 'project_not_found';end if;
 company:=(_data->>'company_id')::uuid;
 select owner_id into actual_owner from public.biiz_companies where id=company;
 if actual_owner is distinct from auth.uid() then raise exception 'company_not_authorized';end if;
 if (_data->>'signed_on')::date>(now() at time zone 'Europe/Paris')::date then raise exception 'invalid_signature_date';end if;
 select * into old_c from public.os_contracts where id=_id and org_id=_org and project_id=_project for update;
 if found then
  if old_c.revision<>_revision then raise exception 'contract_conflict';end if;
  if old_c.company_id<>company and exists(select 1 from public.os_contract_receivables where contract_id=_id) then raise exception 'contract_client_locked';end if;
 elsif _revision<>0 then raise exception 'contract_not_found';
 end if;
 insert into public.os_contracts(id,org_id,project_id,company_id,reference,title,state,signed_on,starts_on,ends_on,currency,fixed_fee_cents,recurring_fee_cents,recurrence_months,commission_bps,commission_basis,payment_terms,commitments,evidence_ref)
 values(_id,_org,_project,company,btrim(_data->>'reference'),btrim(_data->>'title'),_data->>'state',(_data->>'signed_on')::date,(_data->>'starts_on')::date,(_data->>'ends_on')::date,coalesce(_data->>'currency','EUR'),(_data->>'fixed_fee_cents')::bigint,(_data->>'recurring_fee_cents')::bigint,(_data->>'recurrence_months')::int,(_data->>'commission_bps')::int,coalesce(btrim(_data->>'commission_basis'),''),coalesce(btrim(_data->>'payment_terms'),''),btrim(_data->>'commitments'),coalesce(btrim(_data->>'evidence_ref'),''))
 on conflict(id) do update set company_id=excluded.company_id,reference=excluded.reference,title=excluded.title,state=excluded.state,signed_on=excluded.signed_on,starts_on=excluded.starts_on,ends_on=excluded.ends_on,currency=excluded.currency,fixed_fee_cents=excluded.fixed_fee_cents,recurring_fee_cents=excluded.recurring_fee_cents,recurrence_months=excluded.recurrence_months,commission_bps=excluded.commission_bps,commission_basis=excluded.commission_basis,payment_terms=excluded.payment_terms,commitments=excluded.commitments,evidence_ref=excluded.evidence_ref,revision=os_contracts.revision+1,updated_at=now()
 where os_contracts.org_id=_org and os_contracts.project_id=_project and os_contracts.revision=_revision
 returning * into c;
 if not found then raise exception 'contract_conflict';end if;
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'contract',c.id,auth.uid(),btrim(_reason),coalesce(to_jsonb(old_c),'{}'::jsonb),to_jsonb(c));
 return to_jsonb(c);
end $$;
--> statement-breakpoint
create function public.os_record_project_finance(_org uuid,_project uuid,_request uuid,_kind text,_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare previous public.os_finance_operations; c public.os_contracts; r public.os_receivables; receipt public.os_receipts; exp public.os_project_expenses; calc public.os_commission_calculations; result jsonb; eid uuid; amount bigint; evidence text; d date;
begin
 perform os_private.require_human_owner(_org);
 if _request is null or _kind is null or _kind not in ('receivable','receipt','expense','commission') or _data is null or jsonb_typeof(_data)<>'object' or octet_length(_data::text)>12000 then raise exception 'invalid_args';end if;
 if not exists(select 1 from public.os_projects where org_id=_org and id=_project) then raise exception 'project_not_found';end if;
 perform pg_advisory_xact_lock(hashtextextended(_org::text||':'||_request::text,0));
 select * into previous from public.os_finance_operations where org_id=_org and request_id=_request;
 if found then
  if previous.project_id<>_project or previous.kind<>_kind or previous.payload<>_data then raise exception 'invalid_request_id';end if;
  return previous.result;
 end if;
 evidence:=btrim(_data->>'evidence_ref');
 if evidence is null or length(evidence) not between 1 and 2000 then raise exception 'evidence_required';end if;
 amount:=(_data->>'amount_cents')::bigint;
 if amount is null or amount<0 or amount>100000000000 or (_kind<>'commission' and amount=0) then raise exception 'invalid_amount';end if;
 if _kind in ('receivable','commission') then
  select * into c from public.os_contracts where org_id=_org and project_id=_project and id=(_data->>'contract_id')::uuid and state in ('signed','active','ended');
  if not found then raise exception 'contract_not_signed';end if;
  if not exists(select 1 from public.biiz_companies where id=c.company_id and owner_id=auth.uid()) then raise exception 'company_not_authorized';end if;
 end if;
 case _kind
 when 'receivable' then
  insert into public.os_receivables(org_id,label,amount_cents,due_on) values(_org,btrim(_data->>'label'),amount,(_data->>'due_on')::date) returning * into r;
  insert into public.os_contract_receivables(org_id,project_id,contract_id,receivable_id,evidence_ref) values(_org,_project,c.id,r.id,evidence);
  result:=to_jsonb(r);eid:=r.id;
 when 'receipt' then
  select r0.* into r from public.os_receivables r0 join public.os_contract_receivables b on b.org_id=r0.org_id and b.receivable_id=r0.id where b.org_id=_org and b.project_id=_project and r0.id=(_data->>'receivable_id')::uuid;
  if not found then raise exception 'receivable_not_found';end if;
  if length(evidence)>500 then raise exception 'invalid_args';end if;
  -- Existing locked receipt trigger prevents overpayment and future receipts.
  insert into public.os_receipts(org_id,receivable_id,amount_cents,received_on,reference) values(_org,r.id,amount,(_data->>'received_on')::date,evidence) returning * into receipt;
  result:=to_jsonb(receipt);eid:=receipt.id;
 when 'expense' then
  d:=(_data->>'incurred_on')::date;
  if d is null or d>(now() at time zone 'Europe/Paris')::date then raise exception 'invalid_date';end if;
  insert into public.os_project_expenses(org_id,project_id,amount_cents,incurred_on,category,label,state,evidence_ref) values(_org,_project,amount,d,btrim(_data->>'category'),btrim(_data->>'label'),_data->>'state',evidence) returning * into exp;
  result:=to_jsonb(exp);eid:=exp.id;
 when 'commission' then
  if c.commission_bps is null then raise exception 'commission_not_configured';end if;
  if (_data->>'period_end')::date>(now() at time zone 'Europe/Paris')::date then raise exception 'invalid_date';end if;
  insert into public.os_commission_calculations(org_id,project_id,contract_id,period_start,period_end,base_amount_cents,rate_bps,basis,evidence_ref) values(_org,_project,c.id,(_data->>'period_start')::date,(_data->>'period_end')::date,amount,c.commission_bps,c.commission_basis,evidence) returning * into calc;
  result:=to_jsonb(calc);eid:=calc.id;
 end case;
 insert into public.os_finance_operations(org_id,project_id,request_id,kind,payload,result) values(_org,_project,_request,_kind,_data,result);
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'finance_'||_kind,eid,auth.uid(),'Enregistrement déclaratif avec preuve','{}'::jsonb,result);
 return result;
end $$;
--> statement-breakpoint
create function os_private.project_finance_data(_org uuid,_project uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.os_projects where org_id=_org and id=_project) then raise exception 'project_not_found';end if;
 return jsonb_build_object(
 'contracts',coalesce((select jsonb_agg(to_jsonb(c) order by c.updated_at desc) from public.os_contracts c where c.org_id=_org and c.project_id=_project),'[]'::jsonb),
 'receivables',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('contract_id',b.contract_id,'evidence_ref',b.evidence_ref,'received_cents',(select coalesce(sum(x.amount_cents),0) from public.os_receipts x where x.org_id=_org and x.receivable_id=r.id),'receipts',coalesce((select jsonb_agg(to_jsonb(x) order by x.received_on desc) from public.os_receipts x where x.org_id=_org and x.receivable_id=r.id),'[]'::jsonb)) order by r.created_at desc) from public.os_contract_receivables b join public.os_receivables r on r.org_id=b.org_id and r.id=b.receivable_id where b.org_id=_org and b.project_id=_project),'[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(to_jsonb(e) order by e.incurred_on desc) from public.os_project_expenses e where e.org_id=_org and e.project_id=_project),'[]'::jsonb),
 'commissions',coalesce((select jsonb_agg(to_jsonb(c) order by c.period_end desc) from public.os_commission_calculations c where c.org_id=_org and c.project_id=_project),'[]'::jsonb),
 'read_at',now()
 );
end $$;
--> statement-breakpoint
revoke all on function os_private.project_finance_data(uuid,uuid) from public,anon,authenticated;
create function public.os_list_project_finance(_org uuid,_project uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform os_private.require_human_owner(_org);
 return os_private.project_finance_data(_org,_project)||jsonb_build_object('companies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.biiz_companies where owner_id=auth.uid()),'[]'::jsonb));
end $$;
--> statement-breakpoint
revoke all on function public.os_save_contract(uuid,uuid,uuid,integer,jsonb,text),public.os_record_project_finance(uuid,uuid,uuid,text,jsonb),public.os_list_project_finance(uuid,uuid) from public,anon,authenticated;
grant execute on function public.os_save_contract(uuid,uuid,uuid,integer,jsonb,text),public.os_record_project_finance(uuid,uuid,uuid,text,jsonb),public.os_list_project_finance(uuid,uuid) to authenticated;

--> statement-breakpoint
-- Read-only agent access to the authorized organization/project. No financial write action is exposed.
create or replace function public.agent_api(p_token text, p_action text, p_args jsonb default '{}'::jsonb, p_request_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.os_agents;
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  req text := nullif(btrim(coalesce(p_request_id, '')), '');
  writes constant text[] := array['create_mission','update_mission','set_mission_status','create_project','update_project','create_goal','update_goal','create_sop','record_decision','capture','upsert_report','invite_member','record_project_activity'];
  prev public.os_agent_journal;
  t public.os_tasks; t2 public.os_tasks;
  pr public.os_projects; pr2 public.os_projects;
  g public.os_goals; g2 public.os_goals;
  rep public.os_reports;
  v_reason text; jid bigint; rid uuid; res jsonb; today date := (now() at time zone 'Europe/Paris')::date;
  v_title text; v_due date; v_lim int; v_report_kind text;
begin
  if p_token is null or p_token !~ '^biiz_ag_[0-9a-f]{8}_[0-9a-f]{40}$' then raise exception 'agent_unauthorized'; end if;
  select * into a from public.os_agents where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if not found or a.revoked_at is not null or (a.expires_at is not null and a.expires_at <= now()) then
    raise exception 'agent_unauthorized';
  end if;
  if jsonb_typeof(v_args) <> 'object' then raise exception 'invalid_args'; end if;
  if req is not null and char_length(req) > 120 then raise exception 'invalid_request_id'; end if;

  -- From here on this transaction acts as the agent's own identity, never the founder's.
  perform set_config('request.jwt.claim.sub', a.user_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a.user_id, 'role', 'authenticated', 'biiz_agent', a.id)::text, true);
  update public.os_agents set last_used_at = now() where id = a.id;

  if p_action = any(writes) then
    if p_action='record_project_activity' then
      perform os_private.agent_need(a,'reports');
      if req is null then raise exception 'invalid_request_id'; end if;
      perform pg_advisory_xact_lock(hashtextextended(a.id::text||':'||req,0));
    end if;
    if req is not null then
      select * into prev from public.os_agent_journal where agent_id = a.id and request_id = req;
      if found then
        if p_action='record_project_activity' and prev.action<>p_action then raise exception 'invalid_request_id'; end if;
        return jsonb_build_object('ok', true, 'action', p_action, 'replayed', true, 'journal_id', prev.id, 'result', prev.result);
      end if;
    end if;
    if (select count(*) from public.os_agent_journal where agent_id = a.id and created_at > now() - interval '10 minutes') >= 300 then
      raise exception 'agent_rate_limited';
    end if;
  end if;

  case p_action
  -- ── Reads ──
  when 'context' then
    perform os_private.agent_need(a, 'read');
    res := jsonb_build_object(
      'agent', jsonb_build_object('id', a.id, 'name', a.name, 'user_id', a.user_id, 'scopes', to_jsonb(a.scopes)),
      'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'owner_id', o.owner_id) from public.os_orgs o where o.id = a.org_id),
      'today', today,
      'people', coalesce((select jsonb_agg(x) from (
          select jsonb_build_object('user_id', o.owner_id, 'name', 'Propriétaire', 'pole', 'Direction générale', 'owner', true) x from public.os_orgs o where o.id = a.org_id
          union all
          select jsonb_build_object('user_id', m.user_id, 'name', m.display_name, 'pole', m.pole, 'owner', false) from public.os_members m where m.org_id = a.org_id) s), '[]'::jsonb),
      'goals', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'metric', metric, 'due_on', due_on) order by created_at) from public.os_goals where org_id = a.org_id), '[]'::jsonb),
      'projects', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'outcome', outcome, 'goal_id', goal_id, 'due_on', due_on, 'project_kind',project_kind,'project_state',project_state,'client_label',client_label,'profile_revision',profile_revision,'configured_at',configured_at) order by title) from public.os_projects where org_id = a.org_id), '[]'::jsonb),
      'sops', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'pole', pole, 'version', version) order by title, version) from public.os_sops where org_id = a.org_id and title not like 'AXIUM-PDF-%'), '[]'::jsonb),
      'missions_by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.os_tasks where org_id = a.org_id group by status) s), '{}'::jsonb),
      'open_by_priority', coalesce((select jsonb_object_agg(priority, n) from (select priority, count(*) n from public.os_tasks where org_id = a.org_id and status <> 'done' group by priority) s), '{}'::jsonb));
  when 'get_project' then
    perform os_private.agent_need(a, 'read');
    select * into pr from public.os_projects where org_id=a.org_id and id=(v_args->>'id')::uuid;
    if not found then raise exception 'project_not_found'; end if;
    res := to_jsonb(pr);
  when 'get_sop' then
    perform os_private.agent_need(a,'read');
    select to_jsonb(s) into res from public.os_sops s where s.org_id=a.org_id and s.id=(v_args->>'id')::uuid and s.title not like 'AXIUM-PDF-%';
    if not found then raise exception 'sop_not_found'; end if;
  when 'list_mandates' then
    perform os_private.agent_need(a,'read');
    v_lim:=least(greatest(coalesce((v_args->>'limit')::int,100),1),200);
    res:=coalesce((select jsonb_agg(to_jsonb(m) order by m.updated_at desc,m.id) from (select * from public.os_mandates where org_id=a.org_id and (v_args->>'project_id' is null or project_id=(v_args->>'project_id')::uuid) and (coalesce((v_args->>'include_closed')::boolean,false) or state not in ('closed','archived')) order by updated_at desc,id limit v_lim) m),'[]'::jsonb);
  when 'get_project_finance' then
    perform os_private.agent_need(a,'read');
    res:=os_private.project_finance_data(a.org_id,(v_args->>'id')::uuid);
  when 'get_project_operations' then
    perform os_private.agent_need(a,'read');
    select * into pr from public.os_projects where org_id=a.org_id and id=(v_args->>'id')::uuid;
    if not found then raise exception 'project_not_found';end if;
    v_lim:=least(greatest(coalesce((v_args->>'limit')::int,100),1),200);
    res:=jsonb_build_object('project',to_jsonb(pr),
       'mandates',coalesce((select jsonb_agg(to_jsonb(m) order by m.updated_at desc,m.id) from public.os_mandates m where m.org_id=a.org_id and m.project_id=pr.id),'[]'::jsonb),
       'sources',coalesce((select jsonb_agg(to_jsonb(s) order by s.provider,s.external_account_id) from public.os_project_sources s where s.org_id=a.org_id and s.project_id=pr.id),'[]'::jsonb),
       'activity',coalesce((select jsonb_agg(to_jsonb(x) order by x.recorded_at desc,x.id) from (select * from public.os_project_activity where org_id=a.org_id and project_id=pr.id order by recorded_at desc,id limit v_lim) x),'[]'::jsonb));
  when 'list_missions' then
    v_lim := least(greatest(coalesce((v_args->>'limit')::int, 200), 1), 500);
    res := coalesce((select jsonb_agg(os_private.agent_mission_json(t0) order by t0.priority, t0.due_on nulls last, t0.title)
      from (select * from public.os_tasks x
            where x.org_id = a.org_id
              and (coalesce((v_args->>'include_done')::boolean, false) or x.status <> 'done')
              and (v_args->>'status' is null or x.status = v_args->>'status')
              and (v_args->>'priority' is null or x.priority = v_args->>'priority')
              and (v_args->>'project_id' is null or x.project_id = (v_args->>'project_id')::uuid)
              and (v_args->>'q' is null or x.title ilike '%' || (v_args->>'q') || '%' or x.expected ilike '%' || (v_args->>'q') || '%')
            order by x.priority, x.due_on nulls last, x.title limit v_lim) t0), '[]'::jsonb);
  when 'get_mission' then
    select * into t from public.os_tasks where org_id = a.org_id and id = (v_args->>'id')::uuid;
    if not found then raise exception 'mission_not_found'; end if;
    res := os_private.agent_mission_json(t) || jsonb_build_object(
      'status_history', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'actor_id', actor_id, 'from', old_status, 'to', new_status, 'evidence', evidence, 'blocker', blocker) order by created_at) from public.os_audit where org_id = a.org_id and task_id = t.id), '[]'::jsonb),
      'plan_changes', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'actor_id', actor_id, 'reason', os_plan_changes.reason, 'before', old_data, 'after', new_data) order by created_at) from public.os_plan_changes where org_id = a.org_id and entity = 'task' and entity_id = t.id), '[]'::jsonb),
      'agent_journal', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', created_at, 'agent_id', agent_id, 'action', action, 'reason', os_agent_journal.reason) order by created_at) from public.os_agent_journal where org_id = a.org_id and entity_id = t.id), '[]'::jsonb),
      'sop_steps', (select to_jsonb(regexp_split_to_array(btrim(s.steps), E'\\s*\\n\\s*')) from public.os_sops s where s.org_id = a.org_id and s.id = t.sop_id));
  when 'list_decisions' then
    v_lim := least(greatest(coalesce((v_args->>'limit')::int, 50), 1), 200);
    res := coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'rationale', rationale, 'created_at', created_at) order by created_at desc) from (select * from public.os_decisions where org_id = a.org_id order by created_at desc limit v_lim) d), '[]'::jsonb);
  when 'list_reports' then
    v_report_kind := v_args->>'kind';
    if v_report_kind is not null and v_report_kind not in ('sync_morning','dg_daily','dg_close') then raise exception 'invalid_report_kind'; end if;
    v_lim := least(greatest(coalesce((v_args->>'limit')::int, 14), 1), 90);
    res := coalesce((select jsonb_agg(jsonb_build_object('id', id, 'day', day, 'kind', kind, 'title', title, 'body', body, 'author_id', author_id, 'updated_at', updated_at) order by day desc, updated_at desc, id) from (select * from public.os_reports where org_id = a.org_id and (v_report_kind is null or kind = v_report_kind) order by day desc, updated_at desc, id limit v_lim) r), '[]'::jsonb);
  when 'journal' then
    v_lim := least(greatest(coalesce((v_args->>'limit')::int, 50), 1), 200);
    res := coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', created_at, 'agent_id', agent_id, 'actor_id', actor_id, 'action', action, 'entity', entity, 'entity_id', entity_id, 'request_id', request_id, 'reason', j.reason, 'before', before, 'after', after) order by id desc)
      from (select * from public.os_agent_journal where org_id = a.org_id and (v_args->>'entity_id' is null or entity_id = (v_args->>'entity_id')::uuid) order by id desc limit v_lim) j), '[]'::jsonb);

  -- ── Missions ──
  when 'create_mission' then
    perform os_private.agent_need(a, 'missions');
    v_reason := os_private.agent_reason(v_args);
    v_title := btrim(coalesce(v_args->>'title', ''));
    select * into t from public.os_tasks where org_id = a.org_id and lower(btrim(title)) = lower(v_title) order by (status = 'done'), created_at desc limit 1;
    if found and not coalesce((v_args->>'force_new')::boolean, false) then
      -- Never a duplicate: the existing mission is returned, nothing is written.
      return jsonb_build_object('ok', true, 'action', p_action, 'duplicate', true, 'result', os_private.agent_mission_json(t));
    end if;
    insert into public.os_tasks (org_id, project_id, sop_id, assignee_id, title, pole, expected, priority, due_on, effort_minutes, depends_on)
    values (a.org_id, (v_args->>'project_id')::uuid, (v_args->>'sop_id')::uuid,
            os_private.agent_assignee(a, (v_args->>'assignee_id')::uuid), v_title,
            coalesce(nullif(btrim(v_args->>'pole'), ''), 'Direction générale'), btrim(coalesce(v_args->>'expected', '')),
            coalesce(v_args->>'priority', 'P1'), (v_args->>'due_on')::date, coalesce((v_args->>'effort_minutes')::int, 60), (v_args->>'depends_on')::uuid)
    returning * into t;
    res := os_private.agent_mission_json(t);
    jid := os_private.agent_log(a, p_action, 'task', t.id, req, v_reason, v_args, null, res, res);
  when 'update_mission' then
    perform os_private.agent_need(a, 'missions');
    v_reason := os_private.agent_reason(v_args);
    select * into t from public.os_tasks where org_id = a.org_id and id = (v_args->>'id')::uuid for update;
    if not found then raise exception 'mission_not_found'; end if;
    if t.status not in ('todo', 'doing', 'blocked') then raise exception 'mission_closed: une mission soumise ou validée ne se modifie pas'; end if;
    v_due := case when v_args ? 'due_on' then (v_args->>'due_on')::date else t.due_on end;
    if t.due_on is not null and v_due is distinct from t.due_on and not coalesce((v_args->>'confirm_due_change')::boolean, false) then
      raise exception 'due_change_needs_confirmation: échéance validée % ; renvoie confirm_due_change=true pour la modifier', t.due_on;
    end if;
    -- Core fields through the existing audited replanning RPC (os_plan_changes).
    if (v_args ? 'title' and v_args->>'title' is distinct from t.title) or (v_args ? 'expected' and v_args->>'expected' is distinct from t.expected)
       or (v_args ? 'priority' and v_args->>'priority' is distinct from t.priority) or v_due is distinct from t.due_on
       or (v_args ? 'assignee_id' and (v_args->>'assignee_id')::uuid is distinct from t.assignee_id) then
      perform public.os_replan_task(a.org_id, t.id,
        coalesce(v_args->>'title', t.title), coalesce(v_args->>'expected', t.expected), coalesce(v_args->>'priority', t.priority), v_due,
        case when v_args ? 'assignee_id' then os_private.agent_assignee(a, (v_args->>'assignee_id')::uuid) else t.assignee_id end, v_reason);
    end if;
    -- Structure fields with the same plan-edit flag and the same journal.
    if (v_args ? 'project_id' and (v_args->>'project_id')::uuid is distinct from t.project_id) or (v_args ? 'pole' and v_args->>'pole' is distinct from t.pole)
       or (v_args ? 'effort_minutes' and (v_args->>'effort_minutes')::int is distinct from t.effort_minutes) then
      select * into t2 from public.os_tasks where id = t.id for update;
      perform set_config('os.plan_edit', 'yes', true);
      update public.os_tasks set
        project_id = case when v_args ? 'project_id' then (v_args->>'project_id')::uuid else project_id end,
        pole = coalesce(nullif(btrim(v_args->>'pole'), ''), pole),
        effort_minutes = coalesce((v_args->>'effort_minutes')::int, effort_minutes)
      where org_id = a.org_id and id = t.id;
      perform set_config('os.plan_edit', 'no', true);
      insert into public.os_plan_changes (org_id, entity, entity_id, actor_id, reason, old_data, new_data)
      select a.org_id, 'task', t.id, a.user_id, v_reason, to_jsonb(t2), to_jsonb(x) from public.os_tasks x where x.id = t.id;
    end if;
    select * into t2 from public.os_tasks where id = t.id;
    if to_jsonb(t2) - 'updated_at' = to_jsonb(t) - 'updated_at' then
      return jsonb_build_object('ok', true, 'action', p_action, 'changed', false, 'result', os_private.agent_mission_json(t2));
    end if;
    res := os_private.agent_mission_json(t2);
    jid := os_private.agent_log(a, p_action, 'task', t.id, req, v_reason, v_args, os_private.agent_mission_json(t), res, res);
  when 'set_mission_status' then
    perform os_private.agent_need(a, 'missions');
    v_reason := os_private.agent_reason(v_args);
    select * into t from public.os_tasks where org_id = a.org_id and id = (v_args->>'id')::uuid for update;
    if not found then raise exception 'mission_not_found'; end if;
    if t.status in ('submitted', 'done') and v_args->>'status' = 'todo' then raise exception 'mission_closed: un agent ne rouvre pas une mission'; end if;
    if v_args->>'status' = 'done' then perform os_private.agent_need(a, 'validate'); end if;
    update public.os_tasks set
      status = v_args->>'status',
      evidence = case when v_args ? 'evidence' then v_args->>'evidence' else evidence end,
      blocker = case when v_args ? 'blocker' then v_args->>'blocker' else blocker end,
      checked_steps = case when v_args ? 'checked_steps' then array(select jsonb_array_elements_text(v_args->'checked_steps')::int) else checked_steps end
    where org_id = a.org_id and id = t.id
    returning * into t2;
    res := os_private.agent_mission_json(t2);
    jid := os_private.agent_log(a, p_action, 'task', t.id, req, v_reason, v_args, os_private.agent_mission_json(t), res, res);

  -- ── Plan: projects, goals, procedures ──
  when 'create_project' then
    perform os_private.agent_need(a, 'plan');
    v_reason := os_private.agent_reason(v_args);
    v_title := btrim(coalesce(v_args->>'title', ''));
    select * into pr from public.os_projects where org_id = a.org_id and lower(btrim(title)) = lower(v_title) limit 1;
    if found then return jsonb_build_object('ok', true, 'action', p_action, 'duplicate', true, 'result', to_jsonb(pr)); end if;
    insert into public.os_projects (org_id, goal_id, title, outcome, due_on)
    values (a.org_id, (v_args->>'goal_id')::uuid, v_title, btrim(coalesce(v_args->>'outcome', '')), (v_args->>'due_on')::date)
    returning * into pr;
    res := to_jsonb(pr);
    jid := os_private.agent_log(a, p_action, 'project', pr.id, req, v_reason, v_args, null, res, res);
  when 'update_project' then
    perform os_private.agent_need(a, 'plan');
    v_reason := os_private.agent_reason(v_args);
    select * into pr from public.os_projects where org_id = a.org_id and id = (v_args->>'id')::uuid for update;
    if not found then raise exception 'project_not_found'; end if;
    v_due := case when v_args ? 'due_on' then (v_args->>'due_on')::date else pr.due_on end;
    if pr.due_on is not null and v_due is distinct from pr.due_on and not coalesce((v_args->>'confirm_due_change')::boolean, false) then
      raise exception 'due_change_needs_confirmation: échéance validée % ; renvoie confirm_due_change=true pour la modifier', pr.due_on;
    end if;
    update public.os_projects set
      title = coalesce(nullif(btrim(v_args->>'title'), ''), title),
      outcome = coalesce(nullif(btrim(v_args->>'outcome'), ''), outcome),
      goal_id = case when v_args ? 'goal_id' then (v_args->>'goal_id')::uuid else goal_id end,
      due_on = v_due
    where org_id = a.org_id and id = pr.id returning * into pr2;
    if to_jsonb(pr2) = to_jsonb(pr) then return jsonb_build_object('ok', true, 'action', p_action, 'changed', false, 'result', to_jsonb(pr2)); end if;
    insert into public.os_plan_changes (org_id, entity, entity_id, actor_id, reason, old_data, new_data) values (a.org_id, 'project', pr.id, a.user_id, v_reason, to_jsonb(pr), to_jsonb(pr2));
    res := to_jsonb(pr2);
    jid := os_private.agent_log(a, p_action, 'project', pr.id, req, v_reason, v_args, to_jsonb(pr), res, res);
  when 'create_goal' then
    perform os_private.agent_need(a, 'plan');
    v_reason := os_private.agent_reason(v_args);
    v_title := btrim(coalesce(v_args->>'title', ''));
    select * into g from public.os_goals where org_id = a.org_id and lower(btrim(title)) = lower(v_title) limit 1;
    if found then return jsonb_build_object('ok', true, 'action', p_action, 'duplicate', true, 'result', to_jsonb(g)); end if;
    insert into public.os_goals (org_id, title, metric, due_on) values (a.org_id, v_title, btrim(coalesce(v_args->>'metric', '')), (v_args->>'due_on')::date) returning * into g;
    res := to_jsonb(g);
    jid := os_private.agent_log(a, p_action, 'goal', g.id, req, v_reason, v_args, null, res, res);
  when 'update_goal' then
    perform os_private.agent_need(a, 'plan');
    v_reason := os_private.agent_reason(v_args);
    select * into g from public.os_goals where org_id = a.org_id and id = (v_args->>'id')::uuid;
    if not found then raise exception 'goal_not_found'; end if;
    v_due := case when v_args ? 'due_on' then (v_args->>'due_on')::date else g.due_on end;
    if g.due_on is not null and v_due is distinct from g.due_on and not coalesce((v_args->>'confirm_due_change')::boolean, false) then
      raise exception 'due_change_needs_confirmation: échéance validée % ; renvoie confirm_due_change=true pour la modifier', g.due_on;
    end if;
    -- Existing audited RPC (os_plan_changes, actor = agent).
    perform public.os_replan_goal(a.org_id, g.id, coalesce(nullif(btrim(v_args->>'title'), ''), g.title), coalesce(nullif(btrim(v_args->>'metric'), ''), g.metric), v_due, v_reason);
    select * into g2 from public.os_goals where id = g.id;
    res := to_jsonb(g2);
    jid := os_private.agent_log(a, p_action, 'goal', g.id, req, v_reason, v_args, to_jsonb(g), res, res);
  when 'create_sop' then
    perform os_private.agent_need(a, 'plan');
    v_reason := os_private.agent_reason(v_args);
    v_title := btrim(coalesce(v_args->>'title', ''));
    insert into public.os_sops (org_id, title, pole, version, steps)
    values (a.org_id, v_title, coalesce(nullif(btrim(v_args->>'pole'), ''), 'Direction générale'),
            coalesce((select max(version) + 1 from public.os_sops where org_id = a.org_id and title = v_title), 1), btrim(coalesce(v_args->>'steps', '')))
    returning id into rid;
    res := (select to_jsonb(s) - 'steps' from public.os_sops s where s.id = rid);
    jid := os_private.agent_log(a, p_action, 'sop', rid, req, v_reason, v_args, null, res, res);

  -- ── Decisions, captures, reports, team ──
  when 'record_decision' then
    perform os_private.agent_need(a, 'decisions');
    insert into public.os_decisions (org_id, title, rationale) values (a.org_id, btrim(coalesce(v_args->>'title', '')), btrim(coalesce(v_args->>'rationale', ''))) returning id into rid;
    res := (select to_jsonb(d) from public.os_decisions d where d.id = rid);
    jid := os_private.agent_log(a, p_action, 'decision', rid, req, coalesce(v_args->>'rationale', ''), v_args, null, res, res);
  when 'capture' then
    perform os_private.agent_need(a, 'missions');
    insert into public.os_inbox (org_id, body) values (a.org_id, btrim(coalesce(v_args->>'body', ''))) returning id into rid;
    res := (select to_jsonb(i) from public.os_inbox i where i.id = rid);
    jid := os_private.agent_log(a, p_action, 'inbox', rid, req, '', v_args, null, res, res);
  when 'upsert_report' then
    perform os_private.agent_need(a, 'reports');
    v_report_kind := coalesce(v_args->>'kind', 'dg_daily');
    if v_report_kind not in ('sync_morning','dg_daily','dg_close') then raise exception 'invalid_report_kind'; end if;
    select * into rep from public.os_reports where org_id = a.org_id and day = coalesce((v_args->>'day')::date, today) and kind = v_report_kind for update;
    insert into public.os_reports (org_id, day, kind, title, body)
    values (a.org_id, coalesce((v_args->>'day')::date, today), v_report_kind, btrim(coalesce(v_args->>'title', case v_report_kind when 'sync_morning' then 'Synchronisation' when 'dg_close' then 'Clôture DG' else 'Rapport DG' end)), btrim(coalesce(v_args->>'body', '')))
    on conflict (org_id, day, kind) do update set title = excluded.title, body = excluded.body, author_id = excluded.author_id, updated_at = now()
    returning id into rid;
    res := (select to_jsonb(r) from public.os_reports r where r.id = rid);
    jid := os_private.agent_log(a, p_action, 'report', rid, req, '', v_args, case when rep.id is null then null else to_jsonb(rep) end, res, res);
  when 'record_project_activity' then
    perform os_private.agent_need(a,'reports');
    v_reason:=os_private.agent_reason(v_args);
    res:=os_private.add_project_activity(a.org_id,(v_args->>'project_id')::uuid,(v_args->>'source_id')::uuid,(v_args->>'mandate_id')::uuid,v_args->>'kind',v_args->>'title',v_args->>'body',v_args->>'evidence_ref',(v_args->>'period_start')::date,(v_args->>'period_end')::date,coalesce(v_args->'metrics','{}'::jsonb),v_reason,req);
    rid:=(res->>'id')::uuid;
    jid:=os_private.agent_log(a,p_action,'project_activity',rid,req,v_reason,v_args,null,res,res);
  when 'invite_member' then
    perform os_private.agent_need(a, 'team');
    v_reason := os_private.agent_reason(v_args);
    insert into public.os_invites (org_id, email, display_name, pole)
    values (a.org_id, lower(btrim(coalesce(v_args->>'email', ''))), btrim(coalesce(v_args->>'display_name', '')), coalesce(nullif(btrim(v_args->>'pole'), ''), 'Delivery'))
    returning id into rid;
    res := (select to_jsonb(i) from public.os_invites i where i.id = rid);
    jid := os_private.agent_log(a, p_action, 'invite', rid, req, v_reason, v_args, null, res, res);
  else
    raise exception 'unknown_action:%', p_action;
  end case;

  return jsonb_build_object('ok', true, 'action', p_action, 'result', res) || case when jid is null then '{}'::jsonb else jsonb_build_object('journal_id', jid) end;
end $$;
--> statement-breakpoint
revoke all on function public.agent_api(text,text,jsonb,text) from public;
grant execute on function public.agent_api(text,text,jsonb,text) to anon,authenticated;
