-- Persist the original Playbook/SOP versions and control native execution.
-- Historical runs cannot be retroactively certified: their snapshots stay NULL.
alter table public.os_playbook_runs add column playbook_snapshot jsonb,add column control_state text not null default 'active' check(control_state in ('active','paused'));
alter table public.os_playbook_run_steps add column sop_snapshot jsonb,add column executor_kind text not null default 'human' check(executor_kind in ('human','agent','automation')),add column executor_agent_id uuid references public.os_agents(id);
alter table public.os_playbook_run_steps add constraint os_step_executor_shape check((executor_kind='human')=(executor_agent_id is null));
revoke insert on public.os_playbook_runs,public.os_playbook_run_steps from authenticated;
revoke insert(org_id,playbook_id,mandate,project_id) on public.os_playbook_runs from authenticated;
revoke insert(org_id,run_id,ordinal,task_id) on public.os_playbook_run_steps from authenticated;
--> statement-breakpoint
create or replace function public.os_launch_playbook(_org uuid,_playbook uuid,_mandate text,_project uuid default null,_priority text default 'P1')
returns jsonb language plpgsql security definer set search_path='' as $fn$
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
 perform os_private.require_human_owner(_org);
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
 insert into public.os_playbook_runs(org_id,playbook_id,mandate,project_id,playbook_snapshot) values(_org,_playbook,_mandate,_project,to_jsonb(pb)) returning id into rid;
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
  insert into public.os_playbook_run_steps(org_id,run_id,ordinal,task_id,sop_snapshot) select _org,rid,n,task_id,to_jsonb(s) from public.os_sops s where s.org_id=_org and s.id=sid;
  previous_id:=task_id;
 end loop;
 if n=0 then raise exception 'empty playbook'; end if;
 return jsonb_build_object('run_id',rid,'created',true,'missions',n);
end
$fn$;

--> statement-breakpoint
revoke all on function public.os_launch_playbook(uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.os_launch_playbook(uuid,uuid,text,uuid,text) to authenticated;
--> statement-breakpoint
create table public.os_sop_execution_reviews(
 id bigint generated always as identity primary key,org_id uuid not null,run_id uuid not null,ordinal integer not null,
 outcome text not null check(outcome in ('PASS','FAIL','BLOCKED')),
 operations text not null check(length(btrim(operations)) between 1 and 6000),
 result text not null check(length(btrim(result)) between 1 and 4000),
 evidence_ref text not null check(length(btrim(evidence_ref)) between 1 and 2000),
 anomalies text not null default '' check(length(anomalies)<=4000),
 corrections text not null default '' check(length(corrections)<=4000),
 cost_cents bigint check(cost_cents between 0 and 100000000000),
 recorded_by uuid not null references auth.users(id),recorded_at timestamptz not null default now(),request_id uuid not null,
 unique(org_id,request_id),foreign key(org_id,run_id) references public.os_playbook_runs(org_id,id),foreign key(run_id,ordinal) references public.os_playbook_run_steps(run_id,ordinal)
);
alter table public.os_sop_execution_reviews enable row level security;
revoke all on public.os_sop_execution_reviews from public,anon,authenticated;
--> statement-breakpoint
create function public.os_set_run_state(_org uuid,_run uuid,_state text,_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_r public.os_playbook_runs; new_r public.os_playbook_runs;
begin
 perform os_private.require_human_owner(_org);
 if _state is null or _state not in ('active','paused') or length(btrim(coalesce(_reason,''))) not between 3 and 2000 then raise exception 'invalid_args';end if;
 select * into old_r from public.os_playbook_runs where org_id=_org and id=_run for update;
 if not found then raise exception 'run_not_found';end if;
 if old_r.control_state=_state then return to_jsonb(old_r);end if;
 update public.os_playbook_runs set control_state=_state where id=_run returning * into new_r;
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'playbook_run',_run,auth.uid(),btrim(_reason),to_jsonb(old_r),to_jsonb(new_r));
 return to_jsonb(new_r);
end $$;
--> statement-breakpoint
create function public.os_assign_run_executor(_org uuid,_run uuid,_ordinal integer,_kind text,_agent uuid,_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_s public.os_playbook_run_steps; new_s public.os_playbook_run_steps;
begin
 perform os_private.require_human_owner(_org);
 if _kind is null or _kind not in ('human','agent','automation') or (_kind='human')<>(_agent is null) or length(btrim(coalesce(_reason,''))) not between 3 and 2000 then raise exception 'invalid_args';end if;
 select * into old_s from public.os_playbook_run_steps where org_id=_org and run_id=_run and ordinal=_ordinal for update;
 if not found then raise exception 'run_not_found';end if;
 if not exists(select 1 from public.os_tasks where org_id=_org and id=old_s.task_id and status in ('todo','doing','blocked')) then raise exception 'mission_closed';end if;
 if _agent is not null and not exists(select 1 from public.os_agents where org_id=_org and id=_agent and revoked_at is null and (expires_at is null or expires_at>now()) and 'missions'=any(scopes)) then raise exception 'agent_unauthorized';end if;
 update public.os_playbook_run_steps set executor_kind=_kind,executor_agent_id=_agent where run_id=_run and ordinal=_ordinal returning * into new_s;
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'run_executor',old_s.task_id,auth.uid(),btrim(_reason),to_jsonb(old_s),to_jsonb(new_s));
 return to_jsonb(new_s);
end $$;
--> statement-breakpoint
create or replace function os_private.check_execution() returns trigger language plpgsql security definer set search_path='' as $$
declare n integer:=0; rs public.os_playbook_run_steps; rstate text; aid uuid; txt text;
begin
 if tg_op='UPDATE' then
  select * into rs from public.os_playbook_run_steps where org_id=new.org_id and task_id=new.id;
  if found then
   select control_state into rstate from public.os_playbook_runs where org_id=new.org_id and id=rs.run_id for share;
   if new.status is distinct from old.status or new.checked_steps is distinct from old.checked_steps then
    if rstate='paused' and (new.status in ('doing','submitted','done') or new.checked_steps is distinct from old.checked_steps) then raise exception 'run_paused';end if;
    select id into aid from public.os_agents where org_id=new.org_id and user_id=auth.uid();
    if aid is not null and (rs.executor_agent_id is distinct from aid or rs.executor_kind='human') then raise exception 'executor_not_assigned';end if;
   end if;
   if rs.sop_snapshot is not null then txt:=rs.sop_snapshot->>'steps';end if;
  end if;
 end if;
 if new.depends_on is not null and new.status in ('doing','submitted','done') and not exists(select 1 from public.os_tasks where org_id=new.org_id and id=new.depends_on and status='done') then raise exception 'dependency not validated';end if;
 if txt is null and new.sop_id is not null then select steps into txt from public.os_sops where org_id=new.org_id and id=new.sop_id;end if;
 if txt is not null then select count(*) into n from regexp_split_to_table(replace(txt,chr(13),''),chr(10)) line where length(btrim(line,chr(32)||chr(9)))>0;end if;
 if exists(select 1 from unnest(new.checked_steps) x where x is null or x<1 or x>n) or cardinality(new.checked_steps)<>(select count(distinct x) from unnest(new.checked_steps) x) then raise exception 'invalid SOP step';end if;
 if new.status in ('submitted','done') and cardinality(new.checked_steps)<>n then raise exception 'SOP steps incomplete';end if;
 return new;
end $$;
--> statement-breakpoint
create function os_private.run_data(_org uuid,_run uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.os_playbook_runs;
begin
 if not os_private.is_owner(_org) then raise exception 'forbidden';end if;
 select * into r from public.os_playbook_runs where org_id=_org and id=_run;
 if not found then raise exception 'run_not_found';end if;
 return jsonb_build_object('run',to_jsonb(r),'steps',coalesce((select jsonb_agg(to_jsonb(rs)||jsonb_build_object('task',to_jsonb(t),'review',(select to_jsonb(v) from public.os_sop_execution_reviews v where v.org_id=_org and v.run_id=_run and v.ordinal=rs.ordinal order by v.id desc limit 1)) order by rs.ordinal) from public.os_playbook_run_steps rs join public.os_tasks t on t.org_id=rs.org_id and t.id=rs.task_id where rs.org_id=_org and rs.run_id=_run),'[]'::jsonb),'reviews',coalesce((select jsonb_agg(to_jsonb(v) order by v.id desc) from (select * from public.os_sop_execution_reviews where org_id=_org and run_id=_run order by id desc limit 200) v),'[]'::jsonb));
end $$;
revoke all on function os_private.run_data(uuid,uuid) from public,anon,authenticated;
create function public.os_get_playbook_run(_org uuid,_run uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform os_private.require_human_owner(_org);return os_private.run_data(_org,_run);end $$;
--> statement-breakpoint
create function public.os_run_task_context(_org uuid) returns table(task_id uuid,run_id uuid,control_state text,sop_snapshot jsonb) language sql stable security definer set search_path='' as $$
 select rs.task_id,rs.run_id,r.control_state,rs.sop_snapshot from public.os_playbook_run_steps rs join public.os_playbook_runs r on r.org_id=rs.org_id and r.id=rs.run_id join public.os_tasks t on t.org_id=rs.org_id and t.id=rs.task_id where auth.uid() is not null and rs.org_id=_org and os_private.is_member(_org) and (os_private.is_owner(_org) or t.assignee_id=auth.uid())
$$;
--> statement-breakpoint
create function public.os_record_sop_review(_org uuid,_run uuid,_ordinal integer,_request uuid,_outcome text,_operations text,_result text,_evidence text,_anomalies text,_corrections text,_cost bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare rs public.os_playbook_run_steps; v public.os_sop_execution_reviews;
begin
 perform os_private.require_human_owner(_org);
 if _request is null then raise exception 'invalid_request_id';end if;
 select * into rs from public.os_playbook_run_steps where org_id=_org and run_id=_run and ordinal=_ordinal;
 if not found then raise exception 'run_not_found';end if;
 if _outcome='PASS' and (rs.sop_snapshot is null or not exists(select 1 from public.os_tasks where org_id=_org and id=rs.task_id and status='done' and length(btrim(evidence))>0)) then raise exception 'qualification_incomplete';end if;
 perform pg_advisory_xact_lock(hashtextextended(_org::text||':'||_request::text,0));
 select * into v from public.os_sop_execution_reviews where org_id=_org and request_id=_request;
 if found then
  if v.run_id<>_run or v.ordinal<>_ordinal or v.outcome is distinct from _outcome or v.operations is distinct from btrim(_operations) or v.result is distinct from btrim(_result) or v.evidence_ref is distinct from btrim(_evidence) or v.anomalies is distinct from coalesce(btrim(_anomalies),'') or v.corrections is distinct from coalesce(btrim(_corrections),'') or v.cost_cents is distinct from _cost then raise exception 'invalid_request_id';end if;
  return to_jsonb(v);
 end if;
 insert into public.os_sop_execution_reviews(org_id,run_id,ordinal,outcome,operations,result,evidence_ref,anomalies,corrections,cost_cents,recorded_by,request_id) values(_org,_run,_ordinal,_outcome,btrim(_operations),btrim(_result),btrim(_evidence),coalesce(btrim(_anomalies),''),coalesce(btrim(_corrections),''),_cost,auth.uid(),_request) returning * into v;
 return to_jsonb(v);
end $$;
--> statement-breakpoint
revoke all on function public.os_set_run_state(uuid,uuid,text,text),public.os_assign_run_executor(uuid,uuid,integer,text,uuid,text),public.os_get_playbook_run(uuid,uuid),public.os_run_task_context(uuid),public.os_record_sop_review(uuid,uuid,integer,uuid,text,text,text,text,text,text,bigint) from public,anon,authenticated;
grant execute on function public.os_set_run_state(uuid,uuid,text,text),public.os_assign_run_executor(uuid,uuid,integer,text,uuid,text),public.os_get_playbook_run(uuid,uuid),public.os_run_task_context(uuid),public.os_record_sop_review(uuid,uuid,integer,uuid,text,text,text,text,text,text,bigint) to authenticated;
--> statement-breakpoint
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
  when 'get_playbook_run' then
    perform os_private.agent_need(a,'read');
    res:=os_private.run_data(a.org_id,(v_args->>'id')::uuid);
  when 'get_project_studio' then
    perform os_private.agent_need(a,'read');
    res:=os_private.project_studio_data(a.org_id,(v_args->>'id')::uuid);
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
      'sop_steps', (select to_jsonb(regexp_split_to_array(btrim(coalesce(rs.sop_snapshot->>'steps',s.steps)), E'\\s*\\n\\s*')) from public.os_sops s left join public.os_playbook_run_steps rs on rs.org_id=s.org_id and rs.task_id=t.id where s.org_id=a.org_id and s.id=t.sop_id),
      'run_context',(select jsonb_build_object('run_id',rs.run_id,'state',r.control_state,'sop_snapshot',rs.sop_snapshot,'executor_kind',rs.executor_kind,'executor_agent_id',rs.executor_agent_id) from public.os_playbook_run_steps rs join public.os_playbook_runs r on r.org_id=rs.org_id and r.id=rs.run_id where rs.org_id=a.org_id and rs.task_id=t.id));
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
