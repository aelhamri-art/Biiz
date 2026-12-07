-- Private organisation-scoped printable templates. No existing records are modified.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('os-procedure-pdfs','os-procedure-pdfs',false,5242880,array['application/pdf'])
on conflict (id) do nothing;
--> statement-breakpoint
create policy os_procedure_pdf_read on storage.objects for select to authenticated
using (bucket_id = 'os-procedure-pdfs' and
  case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/tech-001-v1[.]pdf$'
    then os_private.is_member(split_part(name,'/',1)::uuid) else false end);
--> statement-breakpoint
create policy os_procedure_pdf_insert on storage.objects for insert to authenticated
with check (bucket_id = 'os-procedure-pdfs' and
  case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/tech-001-v1[.]pdf$'
    then os_private.is_owner(split_part(name,'/',1)::uuid) else false end);
-- Deliberately no update/delete policy: blank v1 is immutable. New versions require explicit publication.
