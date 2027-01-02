import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CampagnesPanel } from "@/components/marketing/campagnes";
import { ContenusPanel } from "@/components/tracking/contenus";
import { CalendrierPanel } from "@/components/tracking/calendrier";
import { useMarketing } from "@/components/marketing/use-marketing";
import type { Backend, ProjectTrackingData, ProjectOperationsData } from "./backend";

export function selectGrowthWorkspace(sources:ProjectTrackingData["sources"], selected:string) {
  if(selected) return sources.find(x=>x.id===selected)??null;
  return sources.length===1?sources[0]!:null;
}
export function GrowthWorkspace({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<"campaigns"|"contents"|"calendar">("campaigns");
  const m=useMarketing(workspaceId,false);
  const required=[m.campaigns,m.contents,m.dists,m.links];
  return <section className="space-y-3">
    <p className="text-xs text-slate-400">Planification interne et contenus de cet espace. Modifier un budget local ou un statut ne publie rien et ne change aucun compte publicitaire externe. Les chiffres historiques agrégés sont masqués ici : consulter les observations sourcées.</p>
    <div className="flex flex-wrap gap-2" role="tablist">{(["campaigns","contents","calendar"] as const).map(x=><button type="button" className="bz-btn" role="tab" aria-selected={view===x} key={x} onClick={()=>setView(x)}>{x==="campaigns"?"Campagnes":x==="contents"?"Contenus & diffusions":"Calendrier"}</button>)}</div>
    {required.some(q=>q.isError)?<div role="alert" className="space-y-2"><p>Lecture incomplète. Aucun état fiable ne peut être déduit.</p><button className="bz-btn" type="button" onClick={()=>required.forEach(q=>void q.refetch())}>Réessayer</button></div>:required.some(q=>q.isPending)?<p>Chargement de l’espace…</p>:view==="campaigns"?<CampagnesPanel wsId={workspaceId} m={m} showLegacyMetrics={false}/>:view==="contents"?<ContenusPanel wsId={workspaceId} m={m} showLegacyMetrics={false}/>:<CalendrierPanel wsId={workspaceId}/>}
  </section>;
}
export function GrowthObservations({data}:{data:ProjectOperationsData}) {
  const [filter,setFilter]=useState("");
  const observations=data.activity.filter(a=>a.kind==="performance"||a.kind==="analysis"||a.kind==="recommendation").filter(a=>!filter||a.source_id===filter);
  return <section className="space-y-3">
    <h3 className="font-semibold">Observations, performances et recommandations</h3>
    <p className="text-xs text-slate-400">Les résultats enregistrés ne constituent pas une synchronisation en temps réel. Les périodes ne sont pas cumulées et les devises ne sont pas mélangées. Aucun chiffre n’est estimé.</p>
    <label className="block text-xs">Source<select className="bz-field" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Toutes les sources</option>{data.sources.map(s=><option key={s.id} value={s.id}>{s.label} ({s.state})</option>)}</select></label>
    {!observations.length&&<p className="text-sm text-slate-400">Aucune observation enregistrée pour cette sélection. Performance inconnue.</p>}
    {observations.map(a=>{const source=data.sources.find(s=>s.id===a.source_id);return <article key={a.id} className="rounded-lg border border-white/10 p-3 space-y-2">
      <div className="flex justify-between gap-2"><h4 className="font-medium">{a.title}</h4><span className="text-xs">{a.kind==="performance"?"Performance":a.kind==="analysis"?"Analyse":"Recommandation"}</span></div>
      <p className="text-xs text-slate-400 break-words">Source : {source?source.label+" ("+source.state+")":a.source_id??"Non renseignée"} · Période : {a.period_start&&a.period_end?a.period_start+" – "+a.period_end:"Non précisée"} · Enregistré : {new Date(a.recorded_at).toLocaleString("fr-FR")}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{a.body}</p>
      <dl className="grid grid-cols-2 gap-2">{Object.entries(a.metrics??{}).map(([k,v])=><div key={k} className="border border-white/10 rounded p-2"><dt className="text-xs break-words text-slate-400">{k}</dt><dd className="font-semibold tabular-nums">{v.value===null?"Indisponible":v.value.toLocaleString("fr-FR")+" "+v.unit}</dd></div>)}</dl>
      <p className="text-xs break-words">Preuve : {a.evidence_ref}</p>
    </article>})}
    {data.activity.length===200&&<p className="text-xs">Vue limitée aux 200 dernières activités du dossier.</p>}
  </section>;
}
export function ProjectGrowth({orgId,projectId,backend}:{orgId:string;projectId:string;backend:Backend}) {
  const [selected,setSelected]=useState("");
  const enabled=backend.mode==="live"&&!!backend.listProjectTracking&&!!backend.loadProjectOperations;
  const bindings=useQuery({queryKey:["axium-growth-bindings",backend.mode,backend.userId,orgId,projectId],enabled,queryFn:()=>backend.listProjectTracking!(orgId,projectId),staleTime:0});
  const operations=useQuery({queryKey:["axium-project-ops",backend.mode,backend.userId,orgId,projectId],enabled,queryFn:()=>backend.loadProjectOperations!(orgId,projectId)});
  const sources=bindings.data?.sources??[];
  const active=selectGrowthWorkspace(sources,selected);
  if(!enabled)return <p>Le pilotage Growth nécessite le backend réel.</p>;
  return <div className="space-y-5">
    <section className="space-y-3">
      <h3 className="font-semibold">Production marketing du projet</h3>
      <p className="text-xs text-slate-400">Seuls les espaces rattachés par identifiant exact et autorisés sont proposés. Aucune correspondance par nom.</p>
      <button className="bz-btn" type="button" onClick={()=>{void bindings.refetch();void operations.refetch();}}>Actualiser les sources et observations</button>
      {bindings.isError?<p role="alert">Impossible de vérifier les espaces. Pilotage indisponible.</p>:bindings.isPending||bindings.isFetching?<p>Vérification des rattachements…</p>:!sources.length?<p className="text-sm">Aucun espace marketing vérifié. Rattacher l’espace réel dans Sources avant de piloter les campagnes.</p>:<>
        <label className="block text-xs">Espace marketing<select className="bz-field" value={active?.id??""} onChange={e=>setSelected(e.target.value)}><option value="">Choisir un espace</option>{sources.map(s=><option key={s.id} value={s.id}>{s.label} · {s.workspace_id}</option>)}</select></label>
        {active?<GrowthWorkspace key={active.workspace_id} workspaceId={active.workspace_id}/>:<p>Choisir explicitement l’espace à piloter.</p>}
      </>}
    </section>
    {operations.isError?<p role="alert">Impossible de lire les observations du projet.</p>:operations.isPending?<p>Chargement des observations…</p>:operations.data&&<GrowthObservations data={operations.data}/>}
  </div>;
}
