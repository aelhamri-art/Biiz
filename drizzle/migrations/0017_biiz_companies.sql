-- BIIZ companies: the business that owns a person's spaces (Vendre, Faire connaître, Piloter).
-- Additive only: one new table, one nullable column on workspaces and os_orgs, two RPCs.
-- Space access is unchanged: a company never grants access to a space; it only groups spaces you can already read.
create table if not exists public.biiz_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
--> statement-breakpoint
alter table public.workspaces add column if not exists company_id uuid references public.biiz_companies(id) on delete set null;
--> statement-breakpoint
alter table public.os_orgs add column if not exists company_id uuid references public.biiz_companies(id) on delete set null;
--> statement-breakpoint
create index if not exists workspaces_company_idx on public.workspaces(company_id);
--> statement-breakpoint
create index if not exists os_orgs_company_idx on public.os_orgs(company_id);
--> statement-breakpoint
alter table public.biiz_companies enable row level security;
--> statement-breakpoint
drop policy if exists biiz_company_read on public.biiz_companies;
--> statement-breakpoint
create policy biiz_company_read on public.biiz_companies for select to authenticated using (
  owner_id = auth.uid()
  or exists (select 1 from public.workspaces w where w.company_id = biiz_companies.id and public.is_member(w.id, auth.uid()))
  or exists (select 1 from public.os_orgs o where o.company_id = biiz_companies.id and os_private.is_member(o.id))
);
--> statement-breakpoint
drop policy if exists biiz_company_rename on public.biiz_companies;
--> statement-breakpoint
create policy biiz_company_rename on public.biiz_companies for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
--> statement-breakpoint
drop policy if exists biiz_company_delete on public.biiz_companies;
--> statement-breakpoint
create policy biiz_company_delete on public.biiz_companies for delete to authenticated using (owner_id = auth.uid());
--> statement-breakpoint
-- No insert policy: companies are created through biiz_create_company only.
grant select, update, delete on public.biiz_companies to authenticated;
--> statement-breakpoint
-- Create a company and, in the same transaction, the spaces chosen for it. Returns the company id.
create or replace function public.biiz_create_company(_name text, _spaces text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c uuid; n text := btrim(coalesce(_name, ''));
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if char_length(n) not between 1 and 80 then raise exception 'invalid_name'; end if;
  if _spaces is null or not (_spaces <@ array['vendre','faire-connaitre','piloter']) then raise exception 'invalid_spaces'; end if;
  insert into biiz_companies(name, owner_id) values (n, uid) returning id into c;
  if 'vendre' = any(_spaces) then
    insert into workspaces(name, app, created_by, company_id) values (n, 'sales', uid, c);
  end if;
  if 'faire-connaitre' = any(_spaces) then
    insert into workspaces(name, app, created_by, company_id) values (n, 'marketing', uid, c);
  end if;
  if 'piloter' = any(_spaces) then
    insert into os_orgs(name, owner_id, company_id) values (n, uid, c);
  end if;
  return c;
end $$;
--> statement-breakpoint
-- Put a space you own into a company you own (or take it out with _company null).
create or replace function public.biiz_link_space(_company uuid, _kind text, _space uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if _company is not null and not exists (select 1 from biiz_companies where id = _company and owner_id = uid) then
    raise exception 'not_company_owner';
  end if;
  if _kind = 'workspace' then
    if coalesce(public.member_role(_space, uid), '') <> 'owner' then raise exception 'not_space_owner'; end if;
    update workspaces set company_id = _company where id = _space;
  elsif _kind = 'org' then
    if not os_private.is_owner(_space) then raise exception 'not_space_owner'; end if;
    update os_orgs set company_id = _company where id = _space;
  else
    raise exception 'invalid_kind';
  end if;
end $$;
--> statement-breakpoint
revoke all on function public.biiz_create_company(text, text[]) from public, anon;
--> statement-breakpoint
grant execute on function public.biiz_create_company(text, text[]) to authenticated;
--> statement-breakpoint
revoke all on function public.biiz_link_space(uuid, text, uuid) from public, anon;
--> statement-breakpoint
grant execute on function public.biiz_link_space(uuid, text, uuid) to authenticated;
