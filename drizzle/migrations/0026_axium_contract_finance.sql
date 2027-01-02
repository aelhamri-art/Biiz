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
create function public.os_list_project_finance(_org uuid,_project uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform os_private.require_human_owner(_org);
 if not exists(select 1 from public.os_projects where org_id=_org and id=_project) then raise exception 'project_not_found';end if;
 return jsonb_build_object(
 'companies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.biiz_companies where owner_id=auth.uid()),'[]'::jsonb),
 'contracts',coalesce((select jsonb_agg(to_jsonb(c) order by c.updated_at desc) from public.os_contracts c where c.org_id=_org and c.project_id=_project),'[]'::jsonb),
 'receivables',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('contract_id',b.contract_id,'evidence_ref',b.evidence_ref,'received_cents',(select coalesce(sum(x.amount_cents),0) from public.os_receipts x where x.org_id=_org and x.receivable_id=r.id),'receipts',coalesce((select jsonb_agg(to_jsonb(x) order by x.received_on desc) from public.os_receipts x where x.org_id=_org and x.receivable_id=r.id),'[]'::jsonb)) order by r.created_at desc) from public.os_contract_receivables b join public.os_receivables r on r.org_id=b.org_id and r.id=b.receivable_id where b.org_id=_org and b.project_id=_project),'[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(to_jsonb(e) order by e.incurred_on desc) from public.os_project_expenses e where e.org_id=_org and e.project_id=_project),'[]'::jsonb),
 'commissions',coalesce((select jsonb_agg(to_jsonb(c) order by c.period_end desc) from public.os_commission_calculations c where c.org_id=_org and c.project_id=_project),'[]'::jsonb),
 'read_at',now()
 );
end $$;
--> statement-breakpoint
revoke all on function public.os_save_contract(uuid,uuid,uuid,integer,jsonb,text),public.os_record_project_finance(uuid,uuid,uuid,text,jsonb),public.os_list_project_finance(uuid,uuid) from public,anon,authenticated;
grant execute on function public.os_save_contract(uuid,uuid,uuid,integer,jsonb,text),public.os_record_project_finance(uuid,uuid,uuid,text,jsonb),public.os_list_project_finance(uuid,uuid) to authenticated;
