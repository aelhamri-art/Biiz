-- Maximus daily quota: one counter per person, Paris day and kind. Additive; no existing row is touched.
create table if not exists public.maximus_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('brief','ask')),
  count integer not null default 0,
  primary key (user_id, day, kind)
);
--> statement-breakpoint
alter table public.maximus_usage enable row level security;
--> statement-breakpoint
drop policy if exists maximus_usage_read_own on public.maximus_usage;
--> statement-breakpoint
create policy maximus_usage_read_own on public.maximus_usage for select to authenticated using (user_id = auth.uid());
--> statement-breakpoint
-- No insert/update/delete policy: counters change only through maximus_consume.
create or replace function public.maximus_consume(p_kind text, p_max integer)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_kind not in ('brief','ask') then raise exception 'invalid_kind'; end if;
  insert into public.maximus_usage(user_id, day, kind, count)
  values (auth.uid(), (now() at time zone 'Europe/Paris')::date, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = public.maximus_usage.count + 1
  returning count into n;
  if n > least(greatest(p_max, 0), 50) then raise exception 'maximus_daily_cap'; end if;
  return n;
end $$;
--> statement-breakpoint
revoke all on function public.maximus_consume(text, integer) from public, anon;
--> statement-breakpoint
grant execute on function public.maximus_consume(text, integer) to authenticated;
