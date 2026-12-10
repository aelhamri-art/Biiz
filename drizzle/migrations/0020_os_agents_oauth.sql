-- BIIZ agents, OAuth layer for MCP connectors (ChatGPT apps/plugins, Claude connectors).
-- Requires 0019. Additive: nothing in 0019 changes.
--
-- ChatGPT and Claude connect to a remote MCP server with OAuth 2.1 (authorization code + PKCE S256,
-- dynamic client registration). They cannot paste an API key. This migration lets the org owner
-- approve a connector on a BIIZ consent page; the approval becomes a normal 0019 agent (own machine
-- identity, scopes, journal, revocation) whose token is the OAuth access token. agent_api is unchanged.
--
-- Safeguards
--  * Registration only accepts redirect URIs on chatgpt.com, chat.openai.com, claude.ai, claude.com
--    (HTTPS) or a loopback address (local clients). Registrations are capped per hour.
--  * Only the human owner of the org can approve (os_private.is_org_owner); agents cannot.
--  * Codes: random, stored hashed, single use, 10 minutes, bound to client, redirect URI and PKCE.
--  * The token is generated at exchange and never stored in clear. Reconnecting the same connector
--    revokes its previous agent for that org.

alter table public.os_agents add column if not exists oauth_client_id text;
--> statement-breakpoint
create table if not exists public.os_oauth_clients (
  client_id text primary key,
  client_name text not null check (char_length(btrim(client_name)) between 1 and 100),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 5),
  created_at timestamptz not null default now()
);
--> statement-breakpoint
create table if not exists public.os_oauth_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  client_id text not null references public.os_oauth_clients(client_id),
  redirect_uri text not null,
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43,128}$'),
  org_id uuid not null references public.os_orgs(id),
  scopes text[] not null,
  agent_name text not null check (char_length(btrim(agent_name)) between 1 and 80),
  approved_by uuid not null references auth.users(id),
  resource text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz
);
--> statement-breakpoint
create index if not exists os_oauth_clients_created_idx on public.os_oauth_clients(created_at);
--> statement-breakpoint
alter table public.os_oauth_clients enable row level security;
--> statement-breakpoint
alter table public.os_oauth_codes enable row level security;
--> statement-breakpoint
-- No direct access: everything goes through the functions below.
revoke all on public.os_oauth_clients, public.os_oauth_codes from public, anon, authenticated;
--> statement-breakpoint
grant select (oauth_client_id) on public.os_agents to authenticated;
--> statement-breakpoint
create or replace function os_private.oauth_redirect_ok(u text) returns boolean language sql immutable set search_path = '' as $$
  select u is not null and char_length(u) <= 500 and u !~ '[\s#]' and (
    u ~ '^https://(chatgpt\.com|chat\.openai\.com|claude\.ai|claude\.com)/'
    or u ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?/'
  )
$$;
--> statement-breakpoint
-- Dynamic client registration (RFC 7591), public clients only (token_endpoint_auth_method = none).
create or replace function public.oauth_register(_client_name text, _redirect_uris text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cid text; n text := btrim(coalesce(_client_name, 'Connecteur IA')); u text;
begin
  if _redirect_uris is null or cardinality(_redirect_uris) not between 1 and 5 then raise exception 'invalid_redirect_uri'; end if;
  foreach u in array _redirect_uris loop
    if not os_private.oauth_redirect_ok(u) then raise exception 'invalid_redirect_uri'; end if;
  end loop;
  if (select count(*) from public.os_oauth_clients where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'temporarily_unavailable';
  end if;
  cid := 'biiz_oc_' || encode(extensions.gen_random_bytes(16), 'hex');
  insert into public.os_oauth_clients (client_id, client_name, redirect_uris)
  values (cid, left(case when n = '' then 'Connecteur IA' else n end, 100), _redirect_uris);
  return jsonb_build_object('client_id', cid, 'client_name', left(case when n = '' then 'Connecteur IA' else n end, 100),
    'redirect_uris', to_jsonb(_redirect_uris), 'token_endpoint_auth_method', 'none',
    'grant_types', jsonb_build_array('authorization_code'), 'response_types', jsonb_build_array('code'));
end $$;
--> statement-breakpoint
-- What the consent page shows (signed-in people only).
create or replace function public.oauth_client(_client_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('client_id', client_id, 'client_name', client_name, 'redirect_uris', to_jsonb(redirect_uris))
  from public.os_oauth_clients where client_id = _client_id
$$;
--> statement-breakpoint
-- The owner's approval: returns a one-time code for the redirect.
create or replace function public.oauth_approve(_client_id text, _redirect_uri text, _code_challenge text, _org uuid, _scopes text[], _agent_name text, _resource text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare c public.os_oauth_clients; code text; sc text[] := coalesce(_scopes, array['read']);
begin
  if not os_private.is_org_owner(_org) then raise exception 'forbidden'; end if;
  select * into c from public.os_oauth_clients where client_id = _client_id;
  if not found then raise exception 'invalid_client'; end if;
  if not (_redirect_uri = any(c.redirect_uris)) then raise exception 'invalid_redirect_uri'; end if;
  if not ('read' = any(sc)) then sc := array['read'] || sc; end if;
  if not (sc <@ array['read','missions','plan','validate','decisions','reports','team']::text[]) then raise exception 'invalid_scope'; end if;
  code := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.os_oauth_codes (code_hash, client_id, redirect_uri, code_challenge, org_id, scopes, agent_name, approved_by, resource)
  values (encode(extensions.digest(code, 'sha256'), 'hex'), c.client_id, _redirect_uri, _code_challenge, _org, sc,
          left(btrim(coalesce(nullif(btrim(_agent_name), ''), c.client_name)), 80), auth.uid(), nullif(btrim(coalesce(_resource, '')), ''));
  return code;
end $$;
--> statement-breakpoint
-- Token endpoint: verifies the code and PKCE, then issues a 0019 agent whose token is the access token.
create or replace function public.oauth_token(_code text, _code_verifier text, _client_id text, _redirect_uri text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.os_oauth_codes; agent_user uuid := gen_random_uuid(); prefix text; token text; aid uuid;
begin
  if _code is null or _code !~ '^[0-9a-f]{64}$' or _code_verifier is null or _code_verifier !~ '^[A-Za-z0-9._~-]{43,128}$' then
    raise exception 'invalid_grant';
  end if;
  select * into r from public.os_oauth_codes where code_hash = encode(extensions.digest(_code, 'sha256'), 'hex') for update;
  if not found or r.used_at is not null or r.expires_at <= now() or r.client_id <> coalesce(_client_id, '') or r.redirect_uri <> coalesce(_redirect_uri, '') then
    raise exception 'invalid_grant';
  end if;
  if translate(rtrim(encode(extensions.digest(_code_verifier, 'sha256'), 'base64'), '='), '+/', '-_') <> r.code_challenge then
    raise exception 'invalid_grant';
  end if;
  update public.os_oauth_codes set used_at = now() where code_hash = r.code_hash;
  -- The approval must still be valid: the approver still owns the org.
  if not exists (select 1 from public.os_orgs where id = r.org_id and owner_id = r.approved_by) then raise exception 'invalid_grant'; end if;
  -- One live agent per connector and org.
  update public.os_agents set revoked_at = now(), revoked_by = r.approved_by
  where org_id = r.org_id and oauth_client_id = r.client_id and revoked_at is null;
  prefix := encode(extensions.gen_random_bytes(4), 'hex');
  token := 'biiz_ag_' || prefix || '_' || encode(extensions.gen_random_bytes(20), 'hex');
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, banned_until, created_at, updated_at)
  values (agent_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'agent-' || agent_user || '@agents.biiz.invalid',
          jsonb_build_object('provider', 'biiz-agent', 'providers', jsonb_build_array('biiz-agent'), 'biiz_agent', true),
          jsonb_build_object('name', r.agent_name, 'biiz_agent', true),
          '2999-12-31 00:00:00+00', now(), now());
  insert into public.os_agents (org_id, name, user_id, scopes, token_prefix, token_hash, created_by, oauth_client_id)
  values (r.org_id, r.agent_name, agent_user, r.scopes, prefix, encode(extensions.digest(token, 'sha256'), 'hex'), r.approved_by, r.client_id)
  returning id into aid;
  return jsonb_build_object('access_token', token, 'token_type', 'Bearer', 'scope', array_to_string(r.scopes, ' '), 'agent_id', aid);
end $$;
--> statement-breakpoint
revoke all on function public.oauth_register(text, text[]), public.oauth_client(text), public.oauth_approve(text, text, text, uuid, text[], text, text), public.oauth_token(text, text, text, text), os_private.oauth_redirect_ok(text) from public, anon, authenticated;
--> statement-breakpoint
grant execute on function public.oauth_register(text, text[]), public.oauth_token(text, text, text, text) to anon, authenticated;
--> statement-breakpoint
grant execute on function public.oauth_client(text), public.oauth_approve(text, text, text, uuid, text[], text, text) to authenticated;
--> statement-breakpoint
-- Make the new functions visible to the API right away.
notify pgrst, 'reload schema';
