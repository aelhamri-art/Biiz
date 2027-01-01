-- Preserve all existing reports and the original gateway authorization.
-- Three independent daily slots, one upsert per organization/day/kind.
-- Do not apply before disposable SQL acceptance tests and migration review.
alter table public.os_reports drop constraint if exists os_reports_kind_check;
--> statement-breakpoint
alter table public.os_reports add constraint os_reports_kind_check check (kind in ('sync_morning','dg_daily','dg_close'));
--> statement-breakpoint
create or replace function public.agent_api(p_token text, p_action text, p_args jsonb default '{}'::jsonb, p_request_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.os_agents;
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  req text := nullif(btrim(coalesce(p_request_id, '')), '');
  writes constant text[] := array['create_mission','update_mission','set_mission_status','create_project','update_project','create_goal','update_goal','create_sop','record_decision','capture','upsert_report','invite_member'];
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
    if req is not null then
      select * into prev from public.os_agent_journal where agent_id = a.id and request_id = req;
      if found then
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
    res := jsonb_build_object(
      'agent', jsonb_build_object('id', a.id, 'name', a.name, 'user_id', a.user_id, 'scopes', to_jsonb(a.scopes)),
      'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'owner_id', o.owner_id) from public.os_orgs o where o.id = a.org_id),
      'today', today,
      'people', coalesce((select jsonb_agg(x) from (
          select jsonb_build_object('user_id', o.owner_id, 'name', 'Propriétaire', 'pole', 'Direction générale', 'owner', true) x from public.os_orgs o where o.id = a.org_id
          union all
          select jsonb_build_object('user_id', m.user_id, 'name', m.display_name, 'pole', m.pole, 'owner', false) from public.os_members m where m.org_id = a.org_id) s), '[]'::jsonb),
      'goals', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'metric', metric, 'due_on', due_on) order by created_at) from public.os_goals where org_id = a.org_id), '[]'::jsonb),
      'projects', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'outcome', outcome, 'goal_id', goal_id, 'due_on', due_on) order by title) from public.os_projects where org_id = a.org_id), '[]'::jsonb),
      'sops', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'pole', pole, 'version', version) order by title, version) from public.os_sops where org_id = a.org_id and title not like 'AXIUM-PDF-%'), '[]'::jsonb),
      'missions_by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.os_tasks where org_id = a.org_id group by status) s), '{}'::jsonb),
      'open_by_priority', coalesce((select jsonb_object_agg(priority, n) from (select priority, count(*) n from public.os_tasks where org_id = a.org_id and status <> 'done' group by priority) s), '{}'::jsonb));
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
-- Retain existing entry-point grants; no additional permissions.
revoke all on function public.agent_api(text, text, jsonb, text) from public;
grant execute on function public.agent_api(text, text, jsonb, text) to anon, authenticated;
