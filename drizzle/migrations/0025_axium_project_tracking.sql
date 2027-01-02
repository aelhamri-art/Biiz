-- Reuse public.links, clicks, events and campaigns; no second tracking system.
create unique index if not exists links_workspace_id_id_axium on public.links(workspace_id,id);
create table public.os_project_tracking_links (
 org_id uuid not null, project_id uuid not null, source_id uuid not null,
 workspace_id uuid not null, link_id uuid primary key,
 request_id uuid not null, created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 unique(org_id,request_id),
 foreign key(org_id,project_id,source_id) references public.os_project_sources(org_id,project_id,id),
 foreign key(workspace_id,link_id) references public.links(workspace_id,id) on delete restrict
);
create index os_project_tracking_project_idx on public.os_project_tracking_links(org_id,project_id);
alter table public.os_project_tracking_links enable row level security;
revoke all on public.os_project_tracking_links from public,anon,authenticated;
--> statement-breakpoint
create function os_private.tracking_workspace(_org uuid,_project uuid,_source uuid)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare s public.os_project_sources; w uuid;
begin
 perform os_private.require_human_owner(_org);
 select * into s from public.os_project_sources where org_id=_org and project_id=_project and id=_source and provider='axium_workspace' and state='verified';
 if not found or s.external_account_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'source_unverified';end if;
 w:=s.external_account_id::uuid;
 if not exists(select 1 from public.workspaces where id=w) or public.member_role(w,auth.uid()) is distinct from 'owner' then raise exception 'forbidden';end if;
 return w;
end $$;
--> statement-breakpoint
revoke all on function os_private.tracking_workspace(uuid,uuid,uuid) from public,anon,authenticated;
create function os_private.check_tracking_fields(_dest text,_name text,_src text,_medium text,_campaign text,_content text)
returns void language plpgsql immutable set search_path='' as $$
begin
 -- A stricter WHATWG URL validator also runs before writes in UI and at every redirect.
 if _dest is null or char_length(_dest)>4096 or _dest !~* '^https?://[^/@[:space:]]+([/?#]|$)' or _dest ~ '[[:cntrl:]]' or _dest ~* '^https?://[^/?#]*@' then raise exception 'invalid_destination';end if;
 if _name is null or char_length(btrim(_name)) not between 1 and 200 or _src is null or _src !~ '^[a-z0-9_-]{1,120}$' or _medium is null or _medium !~ '^[a-z0-9_-]{1,120}$' or _campaign is null or _campaign !~ '^[a-z0-9_-]{1,120}$' or (_content is not null and _content !~ '^[a-z0-9_-]{1,120}$') then raise exception 'invalid_args';end if;
end $$;
--> statement-breakpoint
revoke all on function os_private.check_tracking_fields(text,text,text,text,text,text) from public,anon,authenticated;
create function public.os_create_project_tracking(_org uuid,_project uuid,_source uuid,_campaign_id uuid,_request uuid,_name text,_dest text,_src text,_medium text,_campaign text,_content text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid; l public.links; prior public.os_project_tracking_links;
begin
 w:=os_private.tracking_workspace(_org,_project,_source);
 if not exists(select 1 from public.os_projects where org_id=_org and id=_project and project_state<>'archived') then raise exception 'project_not_found';end if;
 if _request is null then raise exception 'invalid_request_id';end if;
 perform os_private.check_tracking_fields(_dest,_name,_src,_medium,_campaign,_content);
 if _campaign_id is null or not exists(select 1 from public.campaigns where id=_campaign_id and workspace_id=w) then raise exception 'campaign_not_found';end if;
 perform pg_advisory_xact_lock(hashtextextended(_org::text||':'||_request::text,0));
 select * into prior from public.os_project_tracking_links where org_id=_org and request_id=_request;
 if found then
  if prior.project_id<>_project or prior.source_id<>_source then raise exception 'invalid_request_id';end if;
  select * into l from public.links where id=prior.link_id and workspace_id=w;
  if l.campaign_id is distinct from _campaign_id or l.name is distinct from btrim(_name) or l.destination_url is distinct from btrim(_dest) or l.utm_source is distinct from _src or l.utm_medium is distinct from _medium or l.utm_campaign is distinct from _campaign or l.utm_content is distinct from _content then raise exception 'invalid_request_id';end if;
  return to_jsonb(l);
 end if;
 insert into public.links(workspace_id,code,name,destination_url,utm_source,utm_medium,utm_campaign,utm_content,campaign_id,created_by)
 values(w,encode(extensions.gen_random_bytes(12),'hex'),btrim(_name),btrim(_dest),_src,_medium,_campaign,_content,_campaign_id,auth.uid()) returning * into l;
 insert into public.os_project_tracking_links(org_id,project_id,source_id,workspace_id,link_id,request_id) values(_org,_project,_source,w,l.id,_request);
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'tracking_link',l.id,auth.uid(),'Création lien tracké','{}'::jsonb,to_jsonb(l));
 return to_jsonb(l);
end $$;
--> statement-breakpoint
create function public.os_update_project_tracking(_org uuid,_project uuid,_link uuid,_name text,_dest text,_src text,_medium text,_campaign text,_content text,_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.os_project_tracking_links; old_l public.links; l public.links; w uuid;
begin
 perform os_private.require_human_owner(_org);
 select * into b from public.os_project_tracking_links where org_id=_org and project_id=_project and link_id=_link;
 if not found then raise exception 'link_not_found';end if;
 w:=os_private.tracking_workspace(_org,_project,b.source_id);
 if w<>b.workspace_id then raise exception 'source_unverified';end if;
 if _reason is null or char_length(btrim(_reason)) not between 3 and 2000 then raise exception 'invalid_args';end if;
 perform os_private.check_tracking_fields(_dest,_name,_src,_medium,_campaign,_content);
 select * into old_l from public.links where id=_link and workspace_id=w for update;
 if not found then raise exception 'link_not_found';end if;
 update public.links set name=btrim(_name),destination_url=btrim(_dest),utm_source=_src,utm_medium=_medium,utm_campaign=_campaign,utm_content=_content where id=_link and workspace_id=w returning * into l;
 insert into public.os_plan_changes(org_id,entity,entity_id,actor_id,reason,old_data,new_data) values(_org,'tracking_link',l.id,auth.uid(),btrim(_reason),to_jsonb(old_l),to_jsonb(l));
 return to_jsonb(l);
end $$;
--> statement-breakpoint
create function public.os_list_project_tracking(_org uuid,_project uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform os_private.require_human_owner(_org);
 if not exists(select 1 from public.os_projects where org_id=_org and id=_project) then raise exception 'project_not_found';end if;
 return jsonb_build_object(
 'sources',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'workspace_id',w.id,'campaigns',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name) from public.campaigns c where c.workspace_id=w.id),'[]'::jsonb)) order by s.label)
 from public.os_project_sources s join public.workspaces w on w.id::text=lower(s.external_account_id)
 where s.org_id=_org and s.project_id=_project and s.provider='axium_workspace' and s.state='verified' and public.member_role(w.id,auth.uid())='owner'),'[]'::jsonb),
 'links',coalesce((select jsonb_agg(to_jsonb(l)||jsonb_build_object('source_id',b.source_id,'source_state',s.state,'clicks',(select count(*) from public.clicks c where c.link_id=l.id and c.workspace_id=l.workspace_id),'lead_events',(select count(*) from public.events e where e.link_id=l.id and e.workspace_id=l.workspace_id and e.name='lead_created'),'purchase_events',(select count(*) from public.events e where e.link_id=l.id and e.workspace_id=l.workspace_id and e.name='purchase')) order by l.created_at desc)
 from public.os_project_tracking_links b join public.links l on l.id=b.link_id and l.workspace_id=b.workspace_id join public.os_project_sources s on s.id=b.source_id and s.org_id=b.org_id and s.project_id=b.project_id where b.org_id=_org and b.project_id=_project and public.is_member(b.workspace_id,auth.uid())),'[]'::jsonb),
 'read_at',now()
 );
end $$;
--> statement-breakpoint
revoke all on function public.os_create_project_tracking(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text),public.os_update_project_tracking(uuid,uuid,uuid,text,text,text,text,text,text,text),public.os_list_project_tracking(uuid,uuid) from public,anon,authenticated;
grant execute on function public.os_create_project_tracking(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text),public.os_update_project_tracking(uuid,uuid,uuid,text,text,text,text,text,text,text),public.os_list_project_tracking(uuid,uuid) to authenticated;
