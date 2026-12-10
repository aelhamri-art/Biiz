-- Restore procedure for migrations 0019 (agents) and 0020 (agents OAuth). Not part of the migration journal.
-- Run with the Lovable agent's SQL tool, one level at a time. Each level is safe to run twice.
--
-- LEVEL 1 — kill switch (seconds, no schema change): every agent and connector stops at once.
--   update public.os_agents set revoked_at = now() where revoked_at is null;
--   (Revoked agents are refused by agent_api and no longer count as owner in os_private.is_owner.)
--
-- LEVEL 2 — functional rollback (below): restores the two pre-0019 functions byte for byte
-- (production md5 of pg_get_functiondef on 2026-12-10: is_owner b33ec661c654eda92d6e5ace77c507a8,
-- enforce_task db8f5781807036ae379b35561e9dce4b), removes every agent/OAuth entry point, and KEEPS the
-- tables (journal, reports, agents) as inert, RLS-protected history. Missions written by agents stay,
-- with their os_audit / os_plan_changes history attributed to the agent identities.
--
-- LEVEL 3 — data removal: deliberately not scripted. Dropping the journal erases the audit trail;
-- decide explicitly and export it first.

begin;

create or replace function os_private.is_owner(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.os_orgs where id=o and owner_id=auth.uid())
$$;

create or replace function os_private.enforce_task() returns trigger language plpgsql security definer set search_path = '' as $function$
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
end $function$;

-- Entry points (0020 then 0019).
drop function if exists public.oauth_token(text, text, text, text);
drop function if exists public.oauth_approve(text, text, text, uuid, text[], text, text);
drop function if exists public.oauth_client(text);
drop function if exists public.oauth_register(text, text[]);
drop function if exists os_private.oauth_redirect_ok(text);
drop function if exists public.agent_api(text, text, jsonb, text);
drop function if exists public.os_agent_create(uuid, text, text[], timestamptz);
drop function if exists public.os_agent_rotate(uuid);
drop function if exists public.os_agent_revoke(uuid);
drop function if exists public.os_agent_set_scopes(uuid, text[]);
drop function if exists os_private.agent_need(public.os_agents, text);
drop function if exists os_private.agent_reason(jsonb);
drop function if exists os_private.agent_log(public.os_agents, text, text, uuid, text, text, jsonb, jsonb, jsonb, jsonb);
drop function if exists os_private.agent_assignee(public.os_agents, uuid);
drop function if exists os_private.agent_mission_json(public.os_tasks);

-- Pending OAuth codes are useless without the functions; agents are all revoked (kept as history).
delete from public.os_oauth_codes;
update public.os_agents set revoked_at = now() where revoked_at is null;

commit;
