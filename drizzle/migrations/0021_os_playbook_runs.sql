-- Additive playbook orchestration; preserves the existing OS and its authorization.
create table public.os_playbook_runs (
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null references public.os_orgs(id),
 playbook_id uuid not null,
 mandate text not null check(mandate ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$'),
 project_id uuid,
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 unique(org_id,id), unique(org_id,playbook_id,mandate),
 foreign key(org_id,playbook_id) references public.os_sops(org_id,id),
 foreign key(org_id,project_id) references public.os_projects(org_id,id)
);
create table public.os_playbook_run_steps (
 org_id uuid not null,
 run_id uuid not null,
 ordinal integer not null check(ordinal between 1 and 100),
 task_id uuid not null,
 primary key(run_id,ordinal), unique(task_id),
 foreign key(org_id,run_id) references public.os_playbook_runs(org_id,id),
 foreign key(org_id,task_id) references public.os_tasks(org_id,id)
);
alter table public.os_playbook_runs enable row level security;
alter table public.os_playbook_run_steps enable row level security;
revoke all on public.os_playbook_runs,public.os_playbook_run_steps from public,anon,authenticated;
grant select on public.os_playbook_runs,public.os_playbook_run_steps to authenticated;
grant insert(org_id,playbook_id,mandate,project_id) on public.os_playbook_runs to authenticated;
grant insert(org_id,run_id,ordinal,task_id) on public.os_playbook_run_steps to authenticated;
create policy os_run_read on public.os_playbook_runs for select to authenticated using(os_private.is_owner(org_id));
create policy os_run_add on public.os_playbook_runs for insert to authenticated with check(os_private.is_owner(org_id) and created_by=auth.uid());
create policy os_run_step_read on public.os_playbook_run_steps for select to authenticated using(os_private.is_owner(org_id));
create policy os_run_step_add on public.os_playbook_run_steps for insert to authenticated with check(os_private.is_owner(org_id));

-- The caller's RLS and existing task triggers apply. A failed step rolls back the entire run.
-- A mandate is an identifier, not permission to execute paid or external actions.
create function public.os_launch_playbook(_org uuid,_playbook uuid,_mandate text,_project uuid default null,_priority text default 'P1')
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare
 pb public.os_sops%rowtype;
 existing_run public.os_playbook_runs%rowtype;
 line text;
 parts text[];
 sop_ids uuid[];
 sid uuid;
 task_id uuid;
 previous_id uuid := null;
 rid uuid;
 n integer := 0;
begin
 if auth.uid() is null or not os_private.is_owner(_org) then raise exception 'forbidden'; end if;
 if _mandate is null or _mandate !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' or _priority is null or _priority not in ('P0','P1','P2') then raise exception 'invalid mandate or priority'; end if;
 select * into pb from public.os_sops where org_id=_org and id=_playbook and title ~ '^PB-[0-9]{2} — ' and version=2;
 if not found then raise exception 'unknown playbook'; end if;
 if _project is not null and not exists(select 1 from public.os_projects where org_id=_org and id=_project) then raise exception 'unknown project'; end if;
 perform pg_advisory_xact_lock(hashtextextended(_org::text||':'||_playbook::text||':'||_mandate,0));
 select * into existing_run from public.os_playbook_runs where org_id=_org and playbook_id=_playbook and mandate=_mandate;
 if found then
  if existing_run.project_id is distinct from _project then raise exception 'mandate already attached to another project'; end if;
  select count(*) into n from public.os_playbook_run_steps where run_id=existing_run.id;
  return jsonb_build_object('run_id',existing_run.id,'created',false,'missions',n);
 end if;
 insert into public.os_playbook_runs(org_id,playbook_id,mandate,project_id) values(_org,_playbook,_mandate,_project) returning id into rid;
 for line in select regexp_split_to_table(replace(pb.steps,chr(13),''),chr(10)) loop
  if line !~ '^[0-9]+[.] ' then continue; end if;
  parts:=regexp_match(line,'^([0-9]+)[.] ([A-Z]{2,4}-[0-9]{3}) — (.+) → preuve : (.+)$');
  if parts is null then raise exception 'invalid playbook line'; end if;
  n:=n+1;
  if n>100 or parts[1]::integer<>n then raise exception 'invalid playbook order'; end if;
  select array_agg(id) into sop_ids from public.os_sops where org_id=_org and version=3 and split_part(title,' — ',1)=parts[2];
  if coalesce(cardinality(sop_ids),0)<>1 then raise exception 'missing or ambiguous SOP: %',parts[2]; end if;
  sid:=sop_ids[1];
  insert into public.os_tasks(org_id,project_id,sop_id,assignee_id,title,pole,expected,priority,depends_on)
  select _org,_project,sid,auth.uid(),left(_mandate||' · '||parts[2]||' — '||parts[3],200),s.pole,left(parts[4],2000),_priority,previous_id
  from public.os_sops s where s.org_id=_org and s.id=sid returning id into task_id;
  insert into public.os_playbook_run_steps(org_id,run_id,ordinal,task_id) values(_org,rid,n,task_id);
  previous_id:=task_id;
 end loop;
 if n=0 then raise exception 'empty playbook'; end if;
 return jsonb_build_object('run_id',rid,'created',true,'missions',n);
end
$fn$;
revoke all on function public.os_launch_playbook(uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.os_launch_playbook(uuid,uuid,text,uuid,text) to authenticated;
