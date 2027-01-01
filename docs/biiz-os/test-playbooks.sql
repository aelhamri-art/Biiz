-- Isolated fixtures, never client data.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into public.os_orgs(name) values ('Playbook fixture') returning id as org \gset
insert into public.os_projects(org_id,title,outcome) values (:'org','Fixture project','Verified output') returning id as project \gset
insert into public.os_sops(org_id,title,pole,version,steps) values
 (:'org','TST-001 — First [RC3 · à tester]','Studio',3,'Check source'),
 (:'org','TST-002 — Second [RC3 · à tester]','Core',3,'Check output');
insert into public.os_sops(org_id,title,pole,version,steps) values
 (:'org','PB-01 — Test [RC2 · à tester]','Core',2,E'1. TST-001 — First → preuve : Proof A\n2. TST-002 — Second → preuve : Proof B') returning id as pb \gset
insert into public.os_sops(org_id,title,pole,version,steps) values
 (:'org','PB-02 — Bad [RC2 · à tester]','Core',2,E'1. TST-001 — First → preuve : Proof A\n2. TST-999 — Missing → preuve : Proof B') returning id as bad \gset
select set_config('test.org',:'org',true),set_config('test.pb',:'pb',true),set_config('test.project',:'project',true),set_config('test.bad',:'bad',true);
do $$
declare a jsonb;b jsonb; o uuid:=current_setting('test.org')::uuid; p uuid:=current_setting('test.pb')::uuid; proj uuid:=current_setting('test.project')::uuid;
begin
 a:=public.os_launch_playbook(o,p,'TEST-1',proj,'P0');
 b:=public.os_launch_playbook(o,p,'TEST-1',proj,'P0');
 if a->>'created'<>'true' or b->>'created'<>'false' or a->>'run_id'<>b->>'run_id' or (a->>'missions')::int<>2 then raise exception 'idempotence failed'; end if;
 if (select count(*) from public.os_tasks where org_id=o)<>2 then raise exception 'wrong number of tasks'; end if;
 if not exists(select 1 from public.os_tasks a join public.os_tasks b on b.depends_on=a.id where a.org_id=o and a.expected='Proof A' and b.expected='Proof B' and b.sop_id is not null and b.priority='P0') then raise exception 'dependency missing';end if;
 begin
  perform public.os_launch_playbook(o,current_setting('test.bad')::uuid,'BAD',proj);
  raise exception 'test: partial launch accepted';
 exception when others then if sqlerrm not like 'missing or ambiguous SOP:%' then raise;end if;end;
 if (select count(*) from public.os_tasks where org_id=o)<>2 or (select count(*) from public.os_playbook_runs where org_id=o)<>1 then raise exception 'partial rollback failed';end if;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$begin
 if exists(select 1 from public.os_playbook_runs) or exists(select 1 from public.os_playbook_run_steps) then raise exception 'run leaked';end if;
 begin
  perform public.os_launch_playbook(current_setting('test.org')::uuid,current_setting('test.pb')::uuid,'FORBIDDEN');
  raise exception 'test: unauthorized launch accepted';
 exception when others then if sqlerrm<>'forbidden' then raise;end if;end;
end$$;
rollback;
