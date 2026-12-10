-- BIIZ agents: dedicated machine identities for authorised AI agents (DG IA, future agents).
-- Additive and reversible. Nothing is disabled: RLS, enforce_task, check_execution and audit_task
-- keep running, now with the agent's own auth identity instead of none.
--
-- How it works
--  * The org owner creates an agent in BizOS (os_agent_create). It gets its own auth.users row
--    (no password, banned from sign-in, flagged biiz_agent) and a random token shown once.
--    Only the SHA-256 of the token is stored.
--  * An agent calls public.agent_api(token, action, args, request_id). The gateway verifies the
--    token, then acts for the rest of the transaction as the agent's own identity
--    (auth.uid() = agent user). Existing owner checks accept an active agent of that org
--    (os_private.is_owner), so the existing triggers and RPCs (os_replan_task, os_replan_goal,
--    enforce_task, check_execution, audit_task) apply unchanged.
--  * Every write is journaled in os_agent_journal (agent, action, reason, before, after) on top of
--    os_audit / os_plan_changes, which now carry the agent's identity, never the founder's.
--  * The owner can revoke or rotate a token at any time; a revoked agent stops being "owner" at once.

create table if not exists public.os_agents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.os_orgs(id),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  user_id uuid not null unique references auth.users(id),
  scopes text[] not null check (
    scopes <@ array['read','missions','plan','validate','decisions','reports','team']::text[]
    and 'read' = any(scopes)
  ),
  token_prefix text not null unique check (token_prefix ~ '^[0-9a-f]{8}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id)
);
--> statement-breakpoint
create index if not exists os_agents_org_idx on public.os_agents(org_id);
--> statement-breakpoint
create table if not exists public.os_agent_journal (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.os_orgs(id),
  agent_id uuid not null references public.os_agents(id),
  actor_id uuid not null references auth.users(id),
  action text not null check (char_length(action) between 1 and 60),
  entity text not null default '',
  entity_id uuid,
  request_id text check (request_id is null or char_length(request_id) between 1 and 120),
  reason text not null default '' check (char_length(reason) <= 2000),
  args jsonb not null default '{}'::jsonb,
  before jsonb,
  after jsonb,
  result jsonb,
  created_at timestamptz not null default now()
);
--> statement-breakpoint
create unique index if not exists os_agent_journal_request_idx on public.os_agent_journal(agent_id, request_id) where request_id is not null;
--> statement-breakpoint
create index if not exists os_agent_journal_org_idx on public.os_agent_journal(org_id, created_at desc);
--> statement-breakpoint
create index if not exists os_agent_journal_entity_idx on public.os_agent_journal(org_id, entity_id);
--> statement-breakpoint
-- Daily DG reports (one per org, day and kind), written by agents, read by the owner.
create table if not exists public.os_reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.os_orgs(id),
  day date not null,
  kind text not null default 'dg_daily' check (kind in ('dg_daily')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  author_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, day, kind)
);
--> statement-breakpoint
alter table public.os_agents enable row level security;
--> statement-breakpoint
alter table public.os_agent_journal enable row level security;
--> statement-breakpoint
alter table public.os_reports enable row level security;
--> statement-breakpoint
revoke all on public.os_agents, public.os_agent_journal, public.os_reports from public, anon, authenticated;
--> statement-breakpoint
-- The token hash is never readable through the API.
grant select (id, org_id, name, user_id, scopes, token_prefix, created_by, created_at, last_used_at, expires_at, revoked_at, revoked_by) on public.os_agents to authenticated;
--> statement-breakpoint
grant select on public.os_agent_journal, public.os_reports to authenticated;
--> statement-breakpoint
-- Strict owner (a human), never an agent: agents cannot see or manage agents.
create or replace function os_private.is_org_owner(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists(select 1 from public.os_orgs where id = o and owner_id = auth.uid())
$$;
--> statement-breakpoint
revoke all on function os_private.is_org_owner(uuid) from public, anon, authenticated;
--> statement-breakpoint
grant execute on function os_private.is_org_owner(uuid) to authenticated;
--> statement-breakpoint
drop policy if exists os_agent_read on public.os_agents;
--> statement-breakpoint
create policy os_agent_read on public.os_agents for select to authenticated using (os_private.is_org_owner(org_id));
--> statement-breakpoint
drop policy if exists os_agent_journal_read on public.os_agent_journal;
--> statement-breakpoint
create policy os_agent_journal_read on public.os_agent_journal for select to authenticated using (os_private.is_org_owner(org_id));
--> statement-breakpoint
drop policy if exists os_report_read on public.os_reports;
--> statement-breakpoint
create policy os_report_read on public.os_reports for select to authenticated using (os_private.is_owner(org_id));
--> statement-breakpoint
-- Owner checks also accept an active (not revoked, not expired) agent of that org.
-- An agent identity cannot sign in, so it only ever acts through agent_api.
create or replace function os_private.is_owner(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    exists(select 1 from public.os_orgs where id = o and owner_id = auth.uid())
    or exists(
      select 1 from public.os_agents a
      where a.org_id = o and a.user_id = auth.uid() and a.revoked_at is null
        and (a.expires_at is null or a.expires_at > now())
    )
  )
$$;
--> statement-breakpoint
-- Same rules as before. Two clarifications: the org owner is always a valid assignee (owner-made
-- tasks were already assigned to themselves), and an agent identity can never be an assignee.
create or replace function os_private.enforce_task() returns trigger language plpgsql security definer set search_path = '' as $$
declare manager boolean;
begin
 manager := os_private.is_owner(new.org_id);
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if exists(select 1 from public.os_agents where user_id = new.assignee_id) then raise exception 'assignee is an agent'; end if;
 if tg_op='INSERT' then
   if not manager or new.status<>'todo' or new.evidence<>'' or new.blocker<>'' then raise exception 'invalid creation'; end if;
   if new.assignee_id<>auth.uid() and not exists(select 1 from public.os_members where org_id=new.org_id and user_id=new.assignee_id) and not exists(select 1 from public.os_orgs where id=new.org_id and owner_id=new.assignee_id) then raise exception 'assignee is not a member'; end if;
 else
   if not manager and old.assignee_id<>auth.uid() then raise exception 'forbidden'; end if;
   if new.status=old.status and manager and current_setting('os.plan_edit',true)='yes' and new.status in ('todo','doing','blocked') and new.evidence=old.evidence and new.blocker=old.blocker then
     if new.assignee_id<>auth.uid() and not exists(select 1 from public.os_members where org_id=new.org_id and user_id=new.assignee_id) and not exists(select 1 from public.os_orgs where id=new.org_id and owner_id=new.assignee_id) then raise exception 'assignee is not a member'; end if;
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
--> statement-breakpoint
-- ─── Owner administration (human owner only) ────────────────────────────────
create or replace function public.os_agent_create(_org uuid, _name text, _scopes text[], _expires_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); agent_user uuid := gen_random_uuid(); prefix text; secret text; token text; aid uuid; n text := btrim(coalesce(_name, ''));
begin
  if not os_private.is_org_owner(_org) then raise exception 'forbidden'; end if;
  if char_length(n) not between 1 and 80 then raise exception 'invalid_name'; end if;
  if _expires_at is not null and _expires_at <= now() then raise exception 'invalid_expiry'; end if;
  prefix := encode(extensions.gen_random_bytes(4), 'hex');
  secret := encode(extensions.gen_random_bytes(20), 'hex');
  token := 'biiz_ag_' || prefix || '_' || secret;
  -- The machine identity: no password, cannot sign in, clearly flagged.
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, banned_until, created_at, updated_at)
  values (agent_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'agent-' || agent_user || '@agents.biiz.invalid',
          jsonb_build_object('provider', 'biiz-agent', 'providers', jsonb_build_array('biiz-agent'), 'biiz_agent', true),
          jsonb_build_object('name', n, 'biiz_agent', true),
          '2999-12-31 00:00:00+00', now(), now());
  insert into public.os_agents (org_id, name, user_id, scopes, token_prefix, token_hash, created_by, expires_at)
  values (_org, n, agent_user, coalesce(_scopes, array['read']), prefix, encode(extensions.digest(token, 'sha256'), 'hex'), uid, _expires_at)
  returning id into aid;
  return jsonb_build_object('id', aid, 'user_id', agent_user, 'prefix', prefix, 'token', token);
end $$;
--> statement-breakpoint
create or replace function public.os_agent_rotate(_agent uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.os_agents; prefix text; token text;
begin
  select * into a from public.os_agents where id = _agent for update;
  if not found or not os_private.is_org_owner(a.org_id) then raise exception 'forbidden'; end if;
  if a.revoked_at is not null then raise exception 'agent_revoked'; end if;
  prefix := encode(extensions.gen_random_bytes(4), 'hex');
  token := 'biiz_ag_' || prefix || '_' || encode(extensions.gen_random_bytes(20), 'hex');
  update public.os_agents set token_prefix = prefix, token_hash = encode(extensions.digest(token, 'sha256'), 'hex') where id = a.id;
  return jsonb_build_object('id', a.id, 'prefix', prefix, 'token', token);
end $$;
--> statement-breakpoint
create or replace function public.os_agent_revoke(_agent uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.os_agents;
begin
  select * into a from public.os_agents where id = _agent for update;
  if not found or not os_private.is_org_owner(a.org_id) then raise exception 'forbidden'; end if;
  update public.os_agents set revoked_at = coalesce(revoked_at, now()), revoked_by = coalesce(revoked_by, auth.uid()) where id = a.id;
end $$;
--> statement-breakpoint
create or replace function public.os_agent_set_scopes(_agent uuid, _scopes text[])
returns void language plpgsql security definer set search_path = '' as $$
declare a public.os_agents;
begin
  select * into a from public.os_agents where id = _agent for update;
  if not found or not os_private.is_org_owner(a.org_id) then raise exception 'forbidden'; end if;
  update public.os_agents set scopes = _scopes where id = a.id;
end $$;
--> statement-breakpoint
revoke all on function public.os_agent_create(uuid, text, text[], timestamptz), public.os_agent_rotate(uuid), public.os_agent_revoke(uuid), public.os_agent_set_scopes(uuid, text[]) from public, anon;
--> statement-breakpoint
grant execute on function public.os_agent_create(uuid, text, text[], timestamptz), public.os_agent_rotate(uuid), public.os_agent_revoke(uuid), public.os_agent_set_scopes(uuid, text[]) to authenticated;
--> statement-breakpoint
-- ─── Agent gateway helpers (private) ────────────────────────────────────────
create or replace function os_private.agent_need(a public.os_agents, scope text) returns void language plpgsql stable set search_path = '' as $$
begin
  if not (scope = any(a.scopes)) then raise exception 'agent_scope_missing:%', scope; end if;
end $$;
--> statement-breakpoint
create or replace function os_private.agent_reason(args jsonb) returns text language plpgsql immutable set search_path = '' as $$
declare r text := btrim(coalesce(args->>'reason', ''));
begin
  if char_length(r) not between 3 and 2000 then raise exception 'reason_required: explique la décision (3 à 2000 caractères)'; end if;
  return r;
end $$;
--> statement-breakpoint
create or replace function os_private.agent_log(a public.os_agents, _action text, _entity text, _entity_id uuid, _request text, _reason text, _args jsonb, _before jsonb, _after jsonb, _result jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare jid bigint;
begin
  insert into public.os_agent_journal (org_id, agent_id, actor_id, action, entity, entity_id, request_id, reason, args, before, after, result)
  values (a.org_id, a.id, a.user_id, _action, coalesce(_entity, ''), _entity_id, _request, coalesce(_reason, ''), coalesce(_args, '{}'::jsonb), _before, _after, _result)
  returning id into jid;
  return jid;
end $$;
--> statement-breakpoint
-- A valid assignee: the org owner or a human member, never an agent.
create or replace function os_private.agent_assignee(a public.os_agents, _user uuid) returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if _user is null then return (select owner_id from public.os_orgs where id = a.org_id); end if;
  if exists(select 1 from public.os_agents where user_id = _user) then raise exception 'assignee_is_agent'; end if;
  if not exists(select 1 from public.os_orgs where id = a.org_id and owner_id = _user)
     and not exists(select 1 from public.os_members where org_id = a.org_id and user_id = _user) then
    raise exception 'assignee_not_member';
  end if;
  return _user;
end $$;
--> statement-breakpoint
create or replace function os_private.agent_mission_json(t public.os_tasks) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'title', t.title, 'priority', t.priority, 'status', t.status, 'due_on', t.due_on,
    'project_id', t.project_id, 'project', (select title from public.os_projects p where p.id = t.project_id),
    'assignee_id', t.assignee_id, 'pole', t.pole, 'expected', t.expected, 'evidence', t.evidence,
    'blocker', t.blocker, 'sop_id', t.sop_id, 'checked_steps', to_jsonb(t.checked_steps),
    'effort_minutes', t.effort_minutes, 'depends_on', t.depends_on,
    'created_at', t.created_at, 'updated_at', t.updated_at)
$$;
--> statement-breakpoint
-- ─── The gateway ────────────────────────────────────────────────────────────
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
  v_title text; v_due date; v_lim int;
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
    v_lim := least(greatest(coalesce((v_args->>'limit')::int, 14), 1), 90);
    res := coalesce((select jsonb_agg(jsonb_build_object('id', id, 'day', day, 'title', title, 'body', body, 'author_id', author_id, 'updated_at', updated_at) order by day desc) from (select * from public.os_reports where org_id = a.org_id order by day desc limit v_lim) r), '[]'::jsonb);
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
    select * into rep from public.os_reports where org_id = a.org_id and day = coalesce((v_args->>'day')::date, today) and kind = 'dg_daily' for update;
    insert into public.os_reports (org_id, day, kind, title, body)
    values (a.org_id, coalesce((v_args->>'day')::date, today), 'dg_daily', btrim(coalesce(v_args->>'title', 'Rapport DG')), btrim(coalesce(v_args->>'body', '')))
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
revoke all on function public.agent_api(text, text, jsonb, text) from public;
--> statement-breakpoint
-- Callable without a user session: the token is the credential, checked inside.
grant execute on function public.agent_api(text, text, jsonb, text) to anon, authenticated;
--> statement-breakpoint
revoke all on function os_private.agent_need(public.os_agents, text), os_private.agent_reason(jsonb),
  os_private.agent_log(public.os_agents, text, text, uuid, text, text, jsonb, jsonb, jsonb, jsonb),
  os_private.agent_assignee(public.os_agents, uuid), os_private.agent_mission_json(public.os_tasks) from public, anon, authenticated;
