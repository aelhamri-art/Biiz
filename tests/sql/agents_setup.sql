-- Fixture: two orgs, two human owners, one member. Run as superuser.
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-00000000000a','owner@axium.test'),
 ('00000000-0000-0000-0000-00000000000b','other@corp.test'),
 ('00000000-0000-0000-0000-00000000000c','member@axium.test');
insert into public.os_orgs(id,name,owner_id) values
 ('10000000-0000-0000-0000-000000000001','Axium','00000000-0000-0000-0000-00000000000a'),
 ('10000000-0000-0000-0000-000000000002','Other','00000000-0000-0000-0000-00000000000b');
insert into public.os_members(org_id,user_id,pole,display_name) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c','Delivery','Sami');
insert into public.os_goals(id,org_id,title,metric,due_on) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Trajectoire 2027','CA','2027-06-30');
insert into public.os_projects(id,org_id,goal_id,title,outcome) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','BKS / Ahmed','Livrable BKS'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',null,'Other project','x');
-- Missions created the normal way: as the human owner (claims + authenticated role).
-- superuser with claims: triggers still see the owner identity
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
insert into public.os_tasks(id,org_id,project_id,assignee_id,title,pole,expected,priority) values
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Finaliser livrable BKS','Direction','Livrable signé','P0'),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001',null,'00000000-0000-0000-0000-00000000000a','Clôturer transfert Le Gabz','Direction','Transfert','P0'),
 ('40000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001',null,'00000000-0000-0000-0000-00000000000a','Recouvrer BKS','Direction','630 €','P0');
update public.os_tasks set status='submitted', evidence='Acte signé' where id in ('40000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000003');
update public.os_tasks set status='done' where id in ('40000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000003');
select public.os_replan_task('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','Finaliser livrable BKS','Livrable signé','P0','2026-12-20','00000000-0000-0000-0000-00000000000a','Échéance validée');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
insert into public.os_tasks(id,org_id,assignee_id,title,pole,expected) values ('40000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','Other task','x','x');

