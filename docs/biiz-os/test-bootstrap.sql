-- Disposable CI database only. Minimal Supabase auth contract for policy testing.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
insert into auth.users values
 ('00000000-0000-0000-0000-000000000001','owner@example.invalid',now()),
 ('00000000-0000-0000-0000-000000000002','executor@example.invalid',now()),
 ('00000000-0000-0000-0000-000000000003','outside@example.invalid',now()),
 ('00000000-0000-0000-0000-000000000004','pending@example.invalid',null);
