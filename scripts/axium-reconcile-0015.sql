-- No client rows or existing policies are modified. Only the exact missing
-- migration-history row is inserted, and only in explicit apply mode.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
select pg_advisory_xact_lock(hashtextextended('AXIUM-000 reconcile migration 0015',0));
lock table drizzle.__drizzle_migrations in share row exclusive mode;
create temporary table axium_expected_ledger on commit drop as
select * from jsonb_to_recordset(:'expected_ledger'::jsonb) as x(idx int,created_at bigint,hash text);
do $check$
declare target record;
 expected_read text := $p$((bucket_id = 'os-procedure-pdfs'::text) AND CASE WHEN (name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/tech-001-v1[.]pdf$'::text) THEN os_private.is_member((split_part(name, '/'::text, 1))::uuid) ELSE false END)$p$;
 expected_insert text := $p$((bucket_id = 'os-procedure-pdfs'::text) AND CASE WHEN (name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/tech-001-v1[.]pdf$'::text) THEN os_private.is_owner((split_part(name, '/'::text, 1))::uuid) ELSE false END)$p$;
begin
 if (select count(*) from pg_temp.axium_expected_ledger)<>16 then raise exception 'invalid expected ledger';end if;
 select * into target from pg_temp.axium_expected_ledger where idx=15;
 if target.created_at<>1796669220000 or target.hash<>'341e3f124609e2802866060faaf600389fbb465814bc601b6bd5d35795dfacbc' then raise exception 'historical migration 0015 bytes changed';end if;
 if exists(select 1 from pg_temp.axium_expected_ledger e where e.idx<15 and (select count(*) from drizzle.__drizzle_migrations m where m.created_at=e.created_at and m.hash=e.hash)<>1) then raise exception 'baseline ledger hash mismatch';end if;
 if exists(select 1 from drizzle.__drizzle_migrations m where m.created_at<=target.created_at and not exists(select 1 from pg_temp.axium_expected_ledger e where e.created_at=m.created_at and e.hash=m.hash)) then raise exception 'unexpected ledger entry';end if;
 if exists(select created_at from drizzle.__drizzle_migrations where created_at<=target.created_at group by created_at having count(*)<>1) then raise exception 'duplicate ledger entry';end if;
 if not exists(select 1 from drizzle.__drizzle_migrations where created_at=target.created_at) and exists(select 1 from drizzle.__drizzle_migrations where created_at>target.created_at) then raise exception 'later migrations already recorded; reconcile separately';end if;
 if not exists(select 1 from storage.buckets where id='os-procedure-pdfs' and name='os-procedure-pdfs' and public=false and file_size_limit=5242880 and allowed_mime_types=array['application/pdf']::text[]) then raise exception 'procedure bucket differs or is missing';end if;
 if not exists(select 1 from pg_class where oid='storage.objects'::regclass and relrowsecurity) then raise exception 'storage RLS is disabled';end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='os_procedure_pdf_read' and cmd='SELECT' and permissive='PERMISSIVE' and roles=array['authenticated']::name[] and with_check is null and regexp_replace(qual,'[[:space:]]','','g')=regexp_replace(expected_read,'[[:space:]]','','g')) then raise exception 'procedure SELECT policy differs or is missing';end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='os_procedure_pdf_insert' and cmd='INSERT' and permissive='PERMISSIVE' and roles=array['authenticated']::name[] and qual is null and regexp_replace(with_check,'[[:space:]]','','g')=regexp_replace(expected_insert,'[[:space:]]','','g')) then raise exception 'procedure INSERT policy differs or is missing';end if;
end
$check$;
select case when exists(select 1 from drizzle.__drizzle_migrations m join pg_temp.axium_expected_ledger e on e.idx=15 and e.created_at=m.created_at and e.hash=m.hash) then 'ALREADY_RECORDED' else 'READY_0015_EXACT_EFFECTS' end as reconciliation;
\if :apply
insert into drizzle.__drizzle_migrations(hash,created_at)
select e.hash,e.created_at from pg_temp.axium_expected_ledger e where e.idx=15 and not exists(select 1 from drizzle.__drizzle_migrations m where m.created_at=e.created_at);
commit;
\else
rollback;
\endif
