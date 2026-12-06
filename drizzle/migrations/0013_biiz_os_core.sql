-- BIIZ OS: additive isolated tables. Run only after security and build checks.

create schema if not exists os_private;
revoke all on schema os_private from public, anon, authenticated;
grant usage on schema os_private to authenticated;

create table public.os_orgs (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(btrim(name)) between 1 and 120),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create table public.os_members (
 org_id uuid not null references public.os_orgs(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete restrict,
 pole text not null check (char_length(btrim(pole)) between 1 and 80),
 created_at timestamptz not null default now(),
 primary key(org_id,user_id)
);
create function os_private.is_owner(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.os_orgs where id=o and owner_id=auth.uid())
$$;
create function os_private.is_member(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select os_private.is_owner(o) or exists(select 1 from public.os_members where org_id=o and user_id=auth.uid())
$$;
revoke all on function os_private.is_owner(uuid),os_private.is_member(uuid) from public,anon,authenticated;
grant execute on function os_private.is_owner(uuid),os_private.is_member(uuid) to authenticated;

create table public.os_goals (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 title text not null check (char_length(btrim(title)) between 1 and 200),
 metric text not null check (char_length(btrim(metric)) between 1 and 300),
 due_on date, created_at timestamptz not null default now(), unique(org_id,id)
);
create table public.os_projects (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 goal_id uuid, title text not null check (char_length(btrim(title)) between 1 and 200),
 outcome text not null check (char_length(btrim(outcome)) between 1 and 1000),
 due_on date, created_at timestamptz not null default now(), unique(org_id,id),
 foreign key(org_id,goal_id) references public.os_goals(org_id,id)
);
create table public.os_sops (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 title text not null check (char_length(btrim(title)) between 1 and 200),
 pole text not null check (char_length(btrim(pole)) between 1 and 80),
 version integer not null check(version>0),
 steps text not null check (char_length(btrim(steps)) between 1 and 20000),
 created_at timestamptz not null default now(),
 unique(org_id,id), unique(org_id,title,version)
);
create table public.os_tasks (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 project_id uuid, sop_id uuid,
 assignee_id uuid not null references auth.users(id),
 title text not null check (char_length(btrim(title)) between 1 and 200),
 pole text not null check (char_length(btrim(pole)) between 1 and 80),
 expected text not null check (char_length(btrim(expected)) between 1 and 2000),
 priority text not null default 'P1' check(priority in ('P0','P1','P2')),
 due_on date, status text not null default 'todo' check(status in ('todo','doing','blocked','submitted','done')),
 evidence text not null default '' check(char_length(evidence)<=10000),
 blocker text not null default '' check(char_length(blocker)<=5000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(org_id,project_id) references public.os_projects(org_id,id),
 foreign key(org_id,sop_id) references public.os_sops(org_id,id),
 check(status not in ('submitted','done') or length(btrim(evidence))>0),
 check(status <> 'blocked' or length(btrim(blocker))>0)
);
create table public.os_inbox (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 author_id uuid not null default auth.uid() references auth.users(id),
 body text not null check (char_length(btrim(body)) between 1 and 10000),
 created_at timestamptz not null default now()
);
create table public.os_audit (
 id bigint generated always as identity primary key,
 org_id uuid not null references public.os_orgs(id),
 task_id uuid not null references public.os_tasks(id),
 actor_id uuid not null references auth.users(id),
 old_status text, new_status text not null,
 created_at timestamptz not null default now()
);
create index os_members_user_idx on public.os_members(user_id,org_id);
create index os_tasks_assignee_idx on public.os_tasks(org_id,assignee_id,status,due_on);
create index os_tasks_sop_idx on public.os_tasks(org_id,sop_id);
create index os_audit_org_idx on public.os_audit(org_id,created_at desc);
create index os_inbox_org_idx on public.os_inbox(org_id,created_at desc);

-- The client cannot change assignee, scope or expected outcome through task status updates.
create function os_private.enforce_task() returns trigger language plpgsql security definer set search_path = '' as $$
declare manager boolean;
begin
 manager := os_private.is_owner(new.org_id);
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if tg_op='INSERT' then
   if not manager or new.status<>'todo' or new.evidence<>'' or new.blocker<>'' then raise exception 'invalid creation'; end if;
   if new.assignee_id<>auth.uid() and not exists(select 1 from public.os_members where org_id=new.org_id and user_id=new.assignee_id) then raise exception 'assignee is not a member'; end if;
 else
   if not manager and old.assignee_id<>auth.uid() then raise exception 'forbidden'; end if;
   if not (
     (old.status='todo' and new.status='doing') or
     (old.status='blocked' and new.status='doing') or
     (old.status in ('todo','doing') and new.status='blocked' and length(btrim(new.blocker))>0) or
     (old.status in ('todo','doing','blocked') and new.status='submitted' and length(btrim(new.evidence))>0) or
     (manager and old.status='submitted' and new.status='done' and new.evidence=old.evidence and new.blocker=old.blocker) or
     (manager and old.status in ('submitted','done') and new.status='todo' and new.evidence='' and new.blocker='' and cardinality(new.checked_steps)=0)
   ) then raise exception 'invalid task transition'; end if;
   new.updated_at := now();
 end if;
 return new;
end $$;
create trigger os_enforce_task before insert or update on public.os_tasks for each row execute function os_private.enforce_task();
create function os_private.audit_task() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 insert into public.os_audit(org_id,task_id,actor_id,old_status,new_status)
 values(new.org_id,new.id,auth.uid(),case when tg_op='UPDATE' then old.status else null end,new.status);
 return new;
end $$;
create trigger os_audit_task after insert or update on public.os_tasks for each row execute function os_private.audit_task();
revoke all on function os_private.enforce_task(),os_private.audit_task() from public,anon,authenticated;

-- Explicit grants and RLS; no anon access and no broad UPDATE/DELETE grants.
do $$
declare t text;
begin
 foreach t in array array['os_orgs','os_members','os_goals','os_projects','os_sops','os_tasks','os_inbox','os_audit'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
grant insert(name) on public.os_orgs to authenticated;
grant insert(org_id,user_id,pole) on public.os_members to authenticated;
grant delete on public.os_members to authenticated;
grant insert(org_id,title,metric,due_on) on public.os_goals to authenticated;
grant insert(org_id,goal_id,title,outcome,due_on) on public.os_projects to authenticated;
grant insert(org_id,title,pole,version,steps) on public.os_sops to authenticated;
grant insert(org_id,project_id,sop_id,assignee_id,title,pole,expected,priority,due_on) on public.os_tasks to authenticated;
grant update(status,evidence,blocker) on public.os_tasks to authenticated;
grant insert(org_id,body) on public.os_inbox to authenticated;
create policy os_org_read on public.os_orgs for select to authenticated using(owner_id=auth.uid() or os_private.is_member(id));
create policy os_org_create on public.os_orgs for insert to authenticated with check(owner_id=auth.uid());
create policy os_member_read on public.os_members for select to authenticated using(os_private.is_owner(org_id) or user_id=auth.uid());
create policy os_member_add on public.os_members for insert to authenticated with check(os_private.is_owner(org_id));
create policy os_member_remove on public.os_members for delete to authenticated using(os_private.is_owner(org_id));
create policy os_goal_read on public.os_goals for select to authenticated using(os_private.is_owner(org_id));
create policy os_goal_add on public.os_goals for insert to authenticated with check(os_private.is_owner(org_id));
create policy os_project_read on public.os_projects for select to authenticated using(os_private.is_owner(org_id));
create policy os_project_add on public.os_projects for insert to authenticated with check(os_private.is_owner(org_id));
create policy os_task_read on public.os_tasks for select to authenticated using(os_private.is_member(org_id) and (os_private.is_owner(org_id) or assignee_id=auth.uid()));
create policy os_task_add on public.os_tasks for insert to authenticated with check(os_private.is_owner(org_id));
create policy os_task_update on public.os_tasks for update to authenticated using(os_private.is_member(org_id) and (os_private.is_owner(org_id) or assignee_id=auth.uid())) with check(os_private.is_member(org_id) and (os_private.is_owner(org_id) or assignee_id=auth.uid()));
create policy os_sop_read on public.os_sops for select to authenticated using(os_private.is_owner(org_id) or (os_private.is_member(org_id) and (exists(select 1 from public.os_members m where m.org_id=os_sops.org_id and m.user_id=auth.uid() and m.pole=os_sops.pole) or exists(select 1 from public.os_tasks t where t.org_id=os_sops.org_id and t.sop_id=os_sops.id and t.assignee_id=auth.uid()))));
create policy os_sop_add on public.os_sops for insert to authenticated with check(os_private.is_owner(org_id));
create policy os_inbox_read on public.os_inbox for select to authenticated using(os_private.is_member(org_id) and (author_id=auth.uid() or os_private.is_owner(org_id)));
create policy os_inbox_add on public.os_inbox for insert to authenticated with check(os_private.is_member(org_id) and author_id=auth.uid());
create policy os_audit_read on public.os_audit for select to authenticated using(os_private.is_owner(org_id));
-- Owner-only decision journal and manual receivables; never claim bank reconciliation.
alter table public.os_members add column display_name text not null default '' check(char_length(display_name)<=120);
alter table public.os_inbox add column processed boolean not null default false;
alter table public.os_audit add column evidence text not null default '', add column blocker text not null default '';
create or replace function os_private.audit_task() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 insert into public.os_audit(org_id,task_id,actor_id,old_status,new_status,evidence,blocker)
 values(new.org_id,new.id,auth.uid(),case when tg_op='UPDATE' then old.status else null end,new.status,new.evidence,new.blocker);
 return new;
end $$;

create table public.os_decisions (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 title text not null check(length(btrim(title)) between 1 and 200),
 rationale text not null check(length(btrim(rationale)) between 1 and 10000),
 created_at timestamptz not null default now()
);
create table public.os_receivables (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 label text not null check(length(btrim(label)) between 1 and 200),
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 due_on date, created_at timestamptz not null default now(), unique(org_id,id)
);
create table public.os_receipts (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 receivable_id uuid not null, amount_cents bigint not null check(amount_cents>0),
 received_on date not null, reference text not null check(length(btrim(reference)) between 1 and 500),
 created_at timestamptz not null default now(),
 foreign key(org_id,receivable_id) references public.os_receivables(org_id,id)
);
create table public.os_invites (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 email text not null check(length(email) between 3 and 320 and email=lower(btrim(email))),
 display_name text not null check(length(btrim(display_name)) between 1 and 120),
 pole text not null check(length(btrim(pole)) between 1 and 80),
 expires_at timestamptz not null default now()+interval '7 days',
 created_at timestamptz not null default now(),
 unique(org_id,email)
);
do $$
declare t text;
begin
 foreach t in array array['os_decisions','os_receivables','os_receipts','os_invites'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy owner_read on public.%I for select to authenticated using(os_private.is_owner(org_id))',t);
  execute format('create policy owner_add on public.%I for insert to authenticated with check(os_private.is_owner(org_id))',t);
 end loop;
end $$;
grant insert(org_id,title,rationale) on public.os_decisions to authenticated;
grant insert(org_id,label,amount_cents,due_on) on public.os_receivables to authenticated;
grant insert(org_id,receivable_id,amount_cents,received_on,reference) on public.os_receipts to authenticated;
grant insert(org_id,email,display_name,pole) on public.os_invites to authenticated;
grant delete on public.os_invites to authenticated;
create policy invite_revoke on public.os_invites for delete to authenticated using(os_private.is_owner(org_id));
grant update(processed) on public.os_inbox to authenticated;
create policy inbox_triage on public.os_inbox for update to authenticated using(os_private.is_owner(org_id)) with check(os_private.is_owner(org_id));
grant insert(display_name) on public.os_members to authenticated;
create index os_receipts_ref_idx on public.os_receipts(org_id,receivable_id);

-- Serialize receipt recording to prohibit concurrent overpayment.
create function os_private.check_receipt() returns trigger language plpgsql security definer set search_path = '' as $$
declare total bigint; already bigint;
begin
 if not os_private.is_owner(new.org_id) then raise exception 'forbidden'; end if;
 select amount_cents into total from public.os_receivables where org_id=new.org_id and id=new.receivable_id for update;
 if total is null then raise exception 'unknown receivable'; end if;
 select coalesce(sum(amount_cents),0) into already from public.os_receipts where org_id=new.org_id and receivable_id=new.receivable_id;
 if new.amount_cents>total-already then raise exception 'amount exceeds outstanding balance'; end if;
 if new.received_on > (now() at time zone 'Europe/Paris')::date then raise exception 'future receipt'; end if;
 return new;
end $$;
create trigger os_check_receipt before insert on public.os_receipts for each row execute function os_private.check_receipt();
revoke all on function os_private.check_receipt() from public,anon,authenticated;

-- Claim only via the current user's verified email, never a caller-provided identity.
create function public.os_claim_invites() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; current_email text;
begin
 if auth.uid() is null then raise exception 'authentication required'; end if;
 select lower(email) into current_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if current_email is null then return 0; end if;
 with claimed as (
  delete from public.os_invites where email=current_email and expires_at>now() returning org_id,pole,display_name
 )
 insert into public.os_members(org_id,user_id,pole,display_name)
 select org_id,auth.uid(),pole,display_name from claimed
 on conflict(org_id,user_id) do nothing;
 get diagnostics n = row_count;
 return n;
end $$;
revoke all on function public.os_claim_invites() from public,anon,authenticated;
grant execute on function public.os_claim_invites() to authenticated;
-- Explicit DG edits are audited; employees cannot modify assignments or approved goals.
create table public.os_plan_changes (
 id bigint generated always as identity primary key,
 org_id uuid not null references public.os_orgs(id),
 entity text not null, entity_id uuid not null,
 actor_id uuid not null references auth.users(id),
 reason text not null check(length(btrim(reason)) between 1 and 2000),
 old_data jsonb not null, new_data jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.os_plan_changes enable row level security;
revoke all on public.os_plan_changes from public,anon,authenticated;
grant select on public.os_plan_changes to authenticated;
create policy os_plan_change_read on public.os_plan_changes for select to authenticated using(os_private.is_owner(org_id));

alter table public.os_tasks
 add column effort_minutes integer not null default 60 check(effort_minutes between 1 and 1440),
 add column checked_steps integer[] not null default '{}'::integer[],
 add column depends_on uuid,
 add constraint os_tasks_org_id_unique unique(org_id,id),
 add constraint os_tasks_dep_same_org foreign key(org_id,depends_on) references public.os_tasks(org_id,id),
 add constraint os_tasks_no_self_dependency check(depends_on is distinct from id);
grant insert(effort_minutes,depends_on) on public.os_tasks to authenticated;
grant update(checked_steps) on public.os_tasks to authenticated;

-- Task metadata edits are allowed only through the owner-checked RPC, never a direct grant.
create or replace function os_private.enforce_task() returns trigger language plpgsql security definer set search_path = '' as $$
declare manager boolean;
begin
 manager := os_private.is_owner(new.org_id);
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if tg_op='INSERT' then
   if not manager or new.status<>'todo' or new.evidence<>'' or new.blocker<>'' then raise exception 'invalid creation'; end if;
   if new.assignee_id<>auth.uid() and not exists(select 1 from public.os_members where org_id=new.org_id and user_id=new.assignee_id) then raise exception 'assignee is not a member'; end if;
 else
   if not manager and old.assignee_id<>auth.uid() then raise exception 'forbidden'; end if;
   if new.status=old.status and manager and current_setting('os.plan_edit',true)='yes' and new.status in ('todo','doing','blocked') and new.evidence=old.evidence and new.blocker=old.blocker then
     if new.assignee_id<>auth.uid() and not exists(select 1 from public.os_members where org_id=new.org_id and user_id=new.assignee_id) then raise exception 'assignee is not a member'; end if;
   elsif new.status=old.status and new.status in ('todo','doing','blocked') and new.checked_steps is distinct from old.checked_steps and new.evidence=old.evidence and new.blocker=old.blocker then
     null;
   elsif not (
     (old.status='todo' and new.status='doing') or
     (old.status='blocked' and new.status='doing') or
     (old.status in ('todo','doing') and new.status='blocked' and length(btrim(new.blocker))>0) or
     (old.status in ('todo','doing','blocked') and new.status='submitted' and length(btrim(new.evidence))>0) or
     (manager and old.status='submitted' and new.status='done' and new.evidence=old.evidence and new.blocker=old.blocker) or
     (manager and old.status in ('submitted','done') and new.status='todo' and new.evidence='' and new.blocker='')
   ) then raise exception 'invalid task transition'; end if;
   new.updated_at := now();
 end if;
 return new;
end $$;

create function public.os_replan_task(_org uuid,_task uuid,_title text,_expected text,_priority text,_due date,_assignee uuid,_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare old_row public.os_tasks; new_row public.os_tasks;
begin
 if not os_private.is_owner(_org) or length(btrim(coalesce(_reason,'')))=0 then raise exception 'forbidden or missing reason'; end if;
 select * into old_row from public.os_tasks where org_id=_org and id=_task for update;
 if not found or old_row.status not in ('todo','doing','blocked') then raise exception 'mission unavailable'; end if;
 perform set_config('os.plan_edit','yes',true);
 update public.os_tasks set title=_title,expected=_expected,priority=_priority,due_on=_due,assignee_id=_assignee where org_id=_org and id=_task returning * into new_row;
 perform set_config('os.plan_edit','no',true);
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'task',_task,auth.uid(),_reason,to_jsonb(old_row),to_jsonb(new_row));
end $$;
revoke all on function public.os_replan_task(uuid,uuid,text,text,text,date,uuid,text) from public,anon,authenticated;
grant execute on function public.os_replan_task(uuid,uuid,text,text,text,date,uuid,text) to authenticated;
create function public.os_replan_goal(_org uuid,_goal uuid,_title text,_metric text,_due date,_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare old_row public.os_goals; new_row public.os_goals;
begin
 if not os_private.is_owner(_org) or length(btrim(coalesce(_reason,'')))=0 then raise exception 'forbidden or missing reason'; end if;
 select * into old_row from public.os_goals where org_id=_org and id=_goal for update;
 if not found then raise exception 'goal unavailable'; end if;
 update public.os_goals set title=_title,metric=_metric,due_on=_due where org_id=_org and id=_goal returning * into new_row;
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'goal',_goal,auth.uid(),_reason,to_jsonb(old_row),to_jsonb(new_row));
end $$;
revoke all on function public.os_replan_goal(uuid,uuid,text,text,date,text) from public,anon,authenticated;
grant execute on function public.os_replan_goal(uuid,uuid,text,text,date,text) to authenticated;
-- Private, transactional onboarding. An import creates one new organisation; never overwrites an existing one.
create table public.os_imports (
 user_id uuid not null references auth.users(id),
 import_key text not null check(length(btrim(import_key)) between 1 and 120),
 org_id uuid not null references public.os_orgs(id),
 created_at timestamptz not null default now(), primary key(user_id,import_key)
);
alter table public.os_imports enable row level security;
revoke all on public.os_imports from public,anon,authenticated;
grant select on public.os_imports to authenticated;
create policy os_import_read on public.os_imports for select to authenticated using(user_id=auth.uid() and os_private.is_owner(org_id));

create function public.os_import_plan(_plan jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
 o uuid; obj jsonb; k text; v uuid; goals jsonb := '{}'::jsonb; projects jsonb := '{}'::jsonb; sops jsonb := '{}'::jsonb;
begin
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if jsonb_typeof(_plan) is distinct from 'object' or _plan->>'format' is distinct from '1' or length(_plan::text)>250000 then raise exception 'invalid plan'; end if;
 k := btrim(coalesce(_plan->>'import_key',''));
 if length(k) not between 1 and 120 then raise exception 'invalid import key'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||k,0));
 select org_id into o from public.os_imports where user_id=auth.uid() and import_key=k;
 if found then return o; end if;
 if jsonb_array_length(coalesce(_plan->'goals','[]'::jsonb))>100 or jsonb_array_length(coalesce(_plan->'projects','[]'::jsonb))>200 or jsonb_array_length(coalesce(_plan->'sops','[]'::jsonb))>100 or jsonb_array_length(coalesce(_plan->'tasks','[]'::jsonb))>500 or jsonb_array_length(coalesce(_plan->'receivables','[]'::jsonb))>200 or jsonb_array_length(coalesce(_plan->'decisions','[]'::jsonb))>200 then raise exception 'plan too large'; end if;
 insert into public.os_orgs(name,owner_id) values (_plan->>'organisation',auth.uid()) returning id into o;
 for obj in select value from jsonb_array_elements(coalesce(_plan->'goals','[]'::jsonb)) loop
  if coalesce(obj->>'key','')='' or goals ? (obj->>'key') then raise exception 'invalid goal key'; end if;
  insert into public.os_goals(org_id,title,metric,due_on) values(o,obj->>'title',obj->>'metric',nullif(obj->>'due_on','')::date) returning id into v;
  goals:=goals||jsonb_build_object(obj->>'key',v);
 end loop;
 for obj in select value from jsonb_array_elements(coalesce(_plan->'projects','[]'::jsonb)) loop
  if coalesce(obj->>'key','')='' or projects ? (obj->>'key') then raise exception 'invalid project key'; end if;
  if obj->>'goal_key' is not null and not (goals ? (obj->>'goal_key')) then raise exception 'unknown goal key'; end if;
  insert into public.os_projects(org_id,goal_id,title,outcome,due_on) values(o,(goals->>(obj->>'goal_key'))::uuid,obj->>'title',obj->>'outcome',nullif(obj->>'due_on','')::date) returning id into v;
  projects:=projects||jsonb_build_object(obj->>'key',v);
 end loop;
 for obj in select value from jsonb_array_elements(coalesce(_plan->'sops','[]'::jsonb)) loop
  if coalesce(obj->>'key','')='' or sops ? (obj->>'key') then raise exception 'invalid SOP key'; end if;
  insert into public.os_sops(org_id,title,pole,version,steps) values(o,obj->>'title',obj->>'pole',coalesce((obj->>'version')::integer,1),obj->>'steps') returning id into v;
  sops:=sops||jsonb_build_object(obj->>'key',v);
 end loop;
 for obj in select value from jsonb_array_elements(coalesce(_plan->'tasks','[]'::jsonb)) loop
  if obj->>'project_key' is not null and not (projects ? (obj->>'project_key')) then raise exception 'unknown project key'; end if;
  if obj->>'sop_key' is not null and not (sops ? (obj->>'sop_key')) then raise exception 'unknown SOP key'; end if;
  insert into public.os_tasks(org_id,project_id,sop_id,assignee_id,title,pole,expected,priority,due_on)
  values(o,(projects->>(obj->>'project_key'))::uuid,(sops->>(obj->>'sop_key'))::uuid,auth.uid(),obj->>'title',obj->>'pole',obj->>'expected',obj->>'priority',nullif(obj->>'due_on','')::date);
 end loop;
 for obj in select value from jsonb_array_elements(coalesce(_plan->'receivables','[]'::jsonb)) loop
  insert into public.os_receivables(org_id,label,amount_cents,due_on) values(o,obj->>'label',(obj->>'amount_cents')::bigint,nullif(obj->>'due_on','')::date);
 end loop;
 for obj in select value from jsonb_array_elements(coalesce(_plan->'decisions','[]'::jsonb)) loop
  insert into public.os_decisions(org_id,title,rationale) values(o,obj->>'title',obj->>'rationale');
 end loop;
 insert into public.os_imports(user_id,import_key,org_id) values(auth.uid(),k,o);
 return o;
end $$;
revoke all on function public.os_import_plan(jsonb) from public,anon,authenticated;
grant execute on function public.os_import_plan(jsonb) to authenticated;

-- A procedure is executed step by step; required steps cannot be bypassed at submission.
create function os_private.check_execution() returns trigger language plpgsql security definer set search_path = '' as $$
declare n integer := 0;
begin
 if new.depends_on is not null and new.status in ('doing','submitted','done') and not exists(select 1 from public.os_tasks where org_id=new.org_id and id=new.depends_on and status='done') then raise exception 'dependency not validated'; end if;
 if new.sop_id is not null then
   select count(*) into n from public.os_sops s cross join lateral regexp_split_to_table(replace(s.steps, chr(13), ''), chr(10)) as step(line) where s.org_id=new.org_id and s.id=new.sop_id and length(btrim(step.line, chr(32)||chr(9)))>0;
 end if;
 if exists(select 1 from unnest(new.checked_steps) x where x is null or x<1 or x>n) or cardinality(new.checked_steps)<>(select count(distinct x) from unnest(new.checked_steps) x) then raise exception 'invalid SOP step'; end if;
 if new.status in ('submitted','done') and cardinality(new.checked_steps)<>n then raise exception 'SOP steps incomplete'; end if;
 return new;
end $$;
create trigger zz_os_check_execution before insert or update on public.os_tasks for each row execute function os_private.check_execution();
revoke all on function os_private.check_execution() from public,anon,authenticated;

-- Expose only readiness of visible tasks, never the details of other people's dependencies.
create function public.os_dependency_readiness(_org uuid) returns table(task_id uuid,ready boolean) language sql stable security definer set search_path = '' as $$
 select t.id,t.depends_on is null or exists(select 1 from public.os_tasks d where d.org_id=t.org_id and d.id=t.depends_on and d.status='done')
 from public.os_tasks t
 where auth.uid() is not null and t.org_id=_org and os_private.is_member(_org) and (os_private.is_owner(_org) or t.assignee_id=auth.uid())
$$;
revoke all on function public.os_dependency_readiness(uuid) from public,anon,authenticated;
grant execute on function public.os_dependency_readiness(uuid) to authenticated;

create unique index os_receipts_reference_unique on public.os_receipts(org_id,receivable_id,reference);

-- Scheduled templates are explicit owner decisions. Materialisation is idempotent and only runs on owner action.
create table public.os_routines (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.os_orgs(id),
 title text not null check(length(btrim(title)) between 1 and 200),
 expected text not null check(length(btrim(expected)) between 1 and 2000),
 pole text not null check(length(btrim(pole)) between 1 and 80),
 assignee_id uuid not null references auth.users(id),
 priority text not null default 'P1' check(priority in ('P0','P1','P2')),
 effort_minutes int not null default 30 check(effort_minutes between 1 and 1440),
 frequency text not null check(frequency in ('daily','weekly')),
 next_due date not null, active boolean not null default true,
 created_at timestamptz not null default now(), unique(org_id,id)
);
alter table public.os_tasks add column routine_id uuid,
 add constraint os_tasks_routine_same_org foreign key(org_id,routine_id) references public.os_routines(org_id,id);
create unique index os_routine_occurrence on public.os_tasks(routine_id,due_on) where routine_id is not null;
alter table public.os_routines enable row level security;
revoke all on public.os_routines from public,anon,authenticated;
grant select on public.os_routines to authenticated;
grant insert(org_id,title,expected,pole,assignee_id,priority,effort_minutes,frequency,next_due) on public.os_routines to authenticated;
grant update(active) on public.os_routines to authenticated;
create policy os_routine_read on public.os_routines for select to authenticated using(os_private.is_owner(org_id));
create policy os_routine_add on public.os_routines for insert to authenticated with check(os_private.is_owner(org_id) and (assignee_id=auth.uid() or exists(select 1 from public.os_members m where m.org_id=os_routines.org_id and m.user_id=os_routines.assignee_id)));
create policy os_routine_pause on public.os_routines for update to authenticated using(os_private.is_owner(org_id)) with check(os_private.is_owner(org_id));

create function public.os_materialize_routines(_org uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare r public.os_routines; day date; today date:=(now() at time zone 'Europe/Paris')::date; step integer; n integer:=0; added integer; loops integer;
begin
 if not os_private.is_owner(_org) then raise exception 'forbidden'; end if;
 for r in select * from public.os_routines where org_id=_org and active and next_due<=today order by next_due,id for update loop
  -- Removed collaborators cannot receive new tasks; the owner must pause/recreate the routine.
  if r.assignee_id<>auth.uid() and not exists(select 1 from public.os_members where org_id=_org and user_id=r.assignee_id) then continue; end if;
  day:=r.next_due; step:=case when r.frequency='daily' then 1 else 7 end; loops:=0;
  while day<=today and loops<31 loop
   insert into public.os_tasks(org_id,title,pole,expected,assignee_id,priority,due_on,effort_minutes,routine_id)
   values(_org,r.title,r.pole,r.expected,r.assignee_id,r.priority,day,r.effort_minutes,r.id)
   on conflict(routine_id,due_on) where routine_id is not null do nothing;
   get diagnostics added=row_count; n:=n+added;
   day:=day+step; loops:=loops+1;
  end loop;
  update public.os_routines set next_due=day where id=r.id;
 end loop;
 return n;
end $$;
revoke all on function public.os_materialize_routines(uuid) from public,anon,authenticated;
grant execute on function public.os_materialize_routines(uuid) to authenticated;
