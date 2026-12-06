-- Disposable fixture identities; no production data.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into public.os_orgs(name) values ('Test organisation') returning id as org \gset
insert into public.os_invites(org_id,email,display_name,pole) values
 (:'org','executor@example.invalid','Executor','Sales'),(:'org','pending@example.invalid','Pending','Growth');
insert into public.os_goals(org_id,title,metric) values (:'org','Goal','3 contracts') returning id as goal \gset
insert into public.os_projects(org_id,goal_id,title,outcome) values (:'org',:'goal','Project','Verified result') returning id as project \gset
insert into public.os_sops(org_id,title,pole,version,steps) values (:'org','Sales SOP','Sales',1,'Execute') returning id as sop \gset
insert into public.os_sops(org_id,title,pole,version,steps) values (:'org','Private SOP','Finance & Operations',1,'Restricted');
insert into public.os_receivables(org_id,label,amount_cents) values (:'org','Test receivable',10000) returning id as debt \gset
insert into public.os_receipts(org_id,receivable_id,amount_cents,received_on,reference) values (:'org',:'debt',4000,current_date,'test-proof');
select set_config('os.test.org',:'org',true),set_config('os.test.debt',:'debt',true);
do $$begin
 begin
  insert into public.os_receipts(org_id,receivable_id,amount_cents,received_on,reference) values (current_setting('os.test.org')::uuid,current_setting('os.test.debt')::uuid,7000,current_date,'overpayment');
  raise exception 'test: overpayment accepted';
 exception when others then if sqlerrm<>'amount exceeds outstanding balance' then raise; end if; end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$begin if public.os_claim_invites()<>0 then raise exception 'unverified email claimed'; end if; end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$begin if public.os_claim_invites()<>1 then raise exception 'verified invite not claimed'; end if; end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into public.os_tasks(org_id,project_id,sop_id,assignee_id,title,pole,expected) values
 (:'org',:'project',:'sop','00000000-0000-0000-0000-000000000002','Delegated','Sales','Proof required') returning id as task \gset
insert into public.os_tasks(org_id,assignee_id,title,pole,expected) values
 (:'org','00000000-0000-0000-0000-000000000001','Owner only','Direction générale','Private proof');
select set_config('os.test.task',:'task',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$begin
 if (select count(*) from public.os_tasks)<>1 then raise exception 'executor task isolation'; end if;
 if (select count(*) from public.os_sops)<>1 then raise exception 'executor SOP isolation'; end if;
 if (select count(*) from public.os_receivables)<>0 then raise exception 'finance leaked'; end if;
 if (select count(*) from public.os_goals)<>0 then raise exception 'strategy leaked'; end if;
 begin
  update public.os_tasks set status='done',evidence='self approval' where id=current_setting('os.test.task')::uuid;
  raise exception 'test: self approval accepted';
 exception when others then if sqlerrm<>'invalid task transition' then raise; end if; end;
 begin
  update public.os_tasks set status='submitted' where id=current_setting('os.test.task')::uuid;
  raise exception 'test: empty proof accepted';
 exception when others then if sqlerrm<>'invalid task transition' then raise; end if; end;
 begin
  update public.os_tasks set assignee_id=auth.uid() where id=current_setting('os.test.task')::uuid;
  raise exception 'test: assignee changed';
 exception when insufficient_privilege then null; end;
end$$;
update public.os_tasks set status='doing' where id=:'task';
do $$begin
 begin
  update public.os_tasks set status='submitted',evidence='without checklist' where id=current_setting('os.test.task')::uuid;
  raise exception 'test: unchecked SOP accepted';
 exception when others then if sqlerrm<>'SOP steps incomplete' then raise; end if; end;
end$$;
update public.os_tasks set checked_steps=array[1] where id=:'task';
update public.os_tasks set status='submitted',evidence='verified result' where id=:'task';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$begin
 if exists(select 1 from public.os_orgs) or exists(select 1 from public.os_tasks) or exists(select 1 from public.os_sops) then raise exception 'outsider leak'; end if;
end$$;
insert into public.os_orgs(name) values ('Other organisation') returning id as other \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$begin if (select count(*) from public.os_orgs)<>1 then raise exception 'owner org isolation'; end if; end$$;
update public.os_tasks set status='done' where id=:'task';
do $$begin
 if not exists(select 1 from public.os_audit where task_id=current_setting('os.test.task')::uuid and new_status='done' and evidence='verified result') then raise exception 'missing audit proof'; end if;
end$$;
delete from public.os_members where org_id=:'org' and user_id='00000000-0000-0000-0000-000000000002';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$begin if exists(select 1 from public.os_tasks) then raise exception 'revoked member retained access'; end if; end$$;
-- Import must be transactional and idempotent and scope all records to the caller.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare first_id uuid; second_id uuid; imported jsonb := '{"format":1,"import_key":"fixture","organisation":"Imported test","goals":[{"key":"g","title":"Goal","metric":"Result"}],"projects":[{"key":"p","goal_key":"g","title":"Project","outcome":"Outcome"}],"sops":[{"key":"s","title":"SOP","pole":"Sales","steps":"Step"}],"tasks":[{"project_key":"p","sop_key":"s","title":"Task","pole":"Sales","expected":"Proof","priority":"P1"}],"receivables":[{"label":"Test","amount_cents":100}],"decisions":[]}'::jsonb;
begin
 first_id:=public.os_import_plan(imported);
 second_id:=public.os_import_plan(imported);
 if first_id<>second_id then raise exception 'duplicate import'; end if;
 if (select count(*) from public.os_tasks where org_id=first_id)<>1 then raise exception 'bad task import'; end if;
 if (select count(*) from public.os_receivables where org_id=first_id)<>1 then raise exception 'bad receivable import'; end if;
 begin
  perform public.os_import_plan(jsonb_set(jsonb_set(imported,'{import_key}','"invalid"'),'{tasks,0,project_key}','"missing"'));
  raise exception 'test: invalid project import accepted';
 exception when others then if sqlerrm<>'unknown project key' then raise; end if; end;
 if exists(select 1 from public.os_imports where import_key='invalid') then raise exception 'invalid import persisted'; end if;
end$$;
-- Verify recurring tasks do not duplicate on repeated generation and remain scoped.
insert into public.os_routines(org_id,title,expected,pole,assignee_id,frequency,next_due)
values (:'org','Daily fixture','Proof','Direction générale','00000000-0000-0000-0000-000000000001','daily',(now() at time zone 'Europe/Paris')::date);
do $$begin
 if public.os_materialize_routines(current_setting('os.test.org')::uuid)<>1 then raise exception 'missing recurrence'; end if;
 if public.os_materialize_routines(current_setting('os.test.org')::uuid)<>0 then raise exception 'duplicate recurrence'; end if;
end$$;
reset role;
rollback;
