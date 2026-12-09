-- Loukas: client tech projects from brief to launch (Piloter). Additive only.
-- One row per client build in an os_org; owner-only, like os_projects and os_sops it creates.
create table if not exists public.os_builds (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.os_orgs(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  client text not null default '' check (char_length(client) <= 200),
  kind text not null check (kind in ('site','webapp','app','automation')),
  brief text not null check (char_length(btrim(brief)) between 1 and 8000),
  spec jsonb not null default '{}'::jsonb,
  prototype_html text check (prototype_html is null or char_length(prototype_html) <= 200000),
  stage text not null default 'cadrage' check (stage in ('cadrage','prototype','construction','recette','en_ligne')),
  checks integer[] not null default '{}',
  live_url text check (live_url is null or (live_url ~ '^https://' and char_length(live_url) <= 500)),
  project_id uuid references public.os_projects(id) on delete set null,
  sop_id uuid references public.os_sops(id) on delete set null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
create index if not exists os_builds_org_idx on public.os_builds(org_id, created_at desc);
--> statement-breakpoint
alter table public.os_builds enable row level security;
--> statement-breakpoint
drop policy if exists os_build_read on public.os_builds;
--> statement-breakpoint
create policy os_build_read on public.os_builds for select to authenticated using (os_private.is_owner(org_id));
--> statement-breakpoint
drop policy if exists os_build_add on public.os_builds;
--> statement-breakpoint
create policy os_build_add on public.os_builds for insert to authenticated with check (os_private.is_owner(org_id));
--> statement-breakpoint
drop policy if exists os_build_edit on public.os_builds;
--> statement-breakpoint
create policy os_build_edit on public.os_builds for update to authenticated using (os_private.is_owner(org_id)) with check (os_private.is_owner(org_id));
--> statement-breakpoint
drop policy if exists os_build_remove on public.os_builds;
--> statement-breakpoint
create policy os_build_remove on public.os_builds for delete to authenticated using (os_private.is_owner(org_id));
--> statement-breakpoint
grant select, insert, update, delete on public.os_builds to authenticated;
--> statement-breakpoint
-- Loukas generations share Maximus' counter under their own kind ('build').
alter table public.maximus_usage drop constraint if exists maximus_usage_kind_check;
--> statement-breakpoint
alter table public.maximus_usage add constraint maximus_usage_kind_check check (kind in ('brief','ask','build'));
--> statement-breakpoint
create or replace function public.maximus_consume(p_kind text, p_max integer)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_kind not in ('brief','ask','build') then raise exception 'invalid_kind'; end if;
  insert into public.maximus_usage(user_id, day, kind, count)
  values (auth.uid(), (now() at time zone 'Europe/Paris')::date, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = public.maximus_usage.count + 1
  returning count into n;
  if n > least(greatest(p_max, 0), 50) then raise exception 'maximus_daily_cap'; end if;
  return n;
end $$;
