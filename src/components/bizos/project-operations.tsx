import { useState,useRef } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { projectProfile,projectPlaybooks,type Snapshot,type Project } from "@/lib/bizos";
import type { Backend,Mandate, MandateState,ProjectSource,ProjectSourceState,ActivityKind,MetricValues } from "./backend";
import { Label, ErrorLine,errorText } from "./primitives";
import { ProjectTracking } from "./project-tracking";
import { ProjectFinance } from "./project-finance";
import { ProjectStudio } from "./project-studio";
import { ProjectGrowth } from "./project-growth";
import { RunControls } from "./run-controls";

const dateTime=(x:string)=>new Date(x).toLocaleString("fr-FR",{timeZone:"Europe/Paris"});
const stateLabel:Record<MandateState,string>={ready:"Prêt",running:"Lancé",blocked:"Bloqué",closed:"Clôturé",archived:"Archivé"};
const sourceLabel:Record<ProjectSourceState,string>={declared:"Déclarée",verified:"Association confirmée",revoked:"Révoquée"};
const activityLabel:Record<ActivityKind,string>={analysis:"Analyse",performance:"Performance",recommendation:"Recommandation",action:"Action",deliverable:"Livrable",evidence:"Preuve",incident:"Incident"};
const val=(f:FormData,k:string)=>String(f.get(k)??"").trim();
const optional=(f:FormData,k:string)=>val(f,k)||null;
const box="rounded-xl border border-white/10 p-3 space-y-3";
const btn="bz-btn";
function QueryError({retry}:{retry:()=>void}){return <div role="alert" className="space-y-2 text-sm text-red-300"><p>Lecture impossible. Ne pas interpréter ce défaut comme une absence de données.</p><button className={btn} type="button" onClick={retry}>Réessayer</button></div>}
function Empty({children}:{children:React.ReactNode}){return <p className="text-sm text-slate-400">{children}</p>}
function useMandates(s:Snapshot,backend:Backend,projectId?:string){
 return useQuery({queryKey:["axium-mandates",backend.mode,backend.userId,s.org.id,projectId??"all"],enabled:s.owner&&backend.mode==="live"&&!!backend.listMandates,queryFn:()=>backend.listMandates!(s.org.id,projectId)});
}
export function MandatePanel({s,backend,project}:{s:Snapshot;backend:Backend;project?:Project}){
 const qc=useQueryClient(),q=useMandates(s,backend,project?.id);
 const [create,setCreate]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [editing,setEditing]=useState<Mandate|null>(null);
 const [nextState,setNextState]=useState<Exclude<MandateState,"running">>("blocked");
 const [showClosed,setShowClosed]=useState(false);
 const playbooks=s.sops.filter(p=>p.version===2&&/^PB-[0-9]{2} — /.test(p.title)).sort((a,b)=>a.title.localeCompare(b.title));
 const suggested=project?projectPlaybooks(projectProfile(project).project_kind):[];
 const candidate=playbooks.find(p=>suggested.some(code=>p.title.startsWith(code+" — ")));
 const enabled=s.owner&&backend.mode==="live"&&!!backend.listMandates;
 async function refresh(){await Promise.all([qc.invalidateQueries({queryKey:["axium-mandates",backend.mode,backend.userId,s.org.id]}),qc.invalidateQueries({queryKey:["bizos-snapshot",backend.mode+":"+backend.userId]})]);}
 async function execute(fn:()=>Promise<void>){setBusy(true);setError("");setMessage("");try{await fn();await refresh();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 if(!enabled)return <Empty>Registre des mandats indisponible dans ce mode.</Empty>;
 return <div className="space-y-3">
  <div className="flex items-center justify-between gap-2"><p className="text-sm text-slate-300">Ordres de direction et exécutions liées</p>{backend.createMandate&&<button type="button" className={btn} onClick={()=>{setCreate(!create);setError("");}}>{create?"Annuler":"Nouveau mandat +"}</button>}</div>
  {create&&<form className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
    await backend.createMandate!(s.org.id,{project_id:project?.id??optional(f,"project"),code:val(f,"code"),title:val(f,"title"),scope:val(f,"scope"),expected:val(f,"expected"),authorization_notes:val(f,"authorization"),priority:val(f,"priority") as "P0"|"P1"|"P2",playbook_id:optional(f,"playbook")});setCreate(false);setMessage("Mandat enregistré. Aucun travail externe n’a été lancé.");
  });}}>
   {!project&&<Label text="Projet (facultatif)"><select name="project" className="bz-field"><option value="">Direction générale</option>{s.projects.filter(p=>projectProfile(p).project_state!=="archived").map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></Label>}
   <div className="grid gap-3 sm:grid-cols-2"><Label text="Identifiant unique"><input name="code" className="bz-field" placeholder="AXIUM-001" required pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,39}" maxLength={40}/></Label><Label text="Priorité"><select name="priority" className="bz-field" defaultValue="P1"><option>P0</option><option>P1</option><option>P2</option></select></Label></div>
   <Label text="Titre"><input name="title" className="bz-field" required maxLength={200}/></Label><Label text="Mandat / périmètre"><textarea name="scope" className="bz-field" required maxLength={10000}/></Label>
   <Label text="Résultat attendu / critères de recette"><textarea name="expected" className="bz-field" required maxLength={4000}/></Label>
   <Label text="Autorisations et limites"><textarea name="authorization" className="bz-field" maxLength={4000} placeholder="Décrire les limites métier, sans secret."/></Label>
   <Label text="Playbook officiel"><select name="playbook" className="bz-field" defaultValue={candidate?.id??""}><option value="">À déterminer / mandat libre</option>{playbooks.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></Label>
   <p className="text-xs text-slate-400">Le lancement crée les missions et dépendances du Playbook ; il ne déclenche pas d’action externe payante.</p>
   <button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer le mandat</button>
  </form>}
  {q.isPending?<Empty>Chargement des mandats…</Empty>:q.isError?<QueryError retry={()=>void q.refetch()}/>:<>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showClosed} onChange={e=>setShowClosed(e.target.checked)}/> Inclure clôturés et archivés</label>
    {!(q.data??[]).some(m=>showClosed||!["closed","archived"].includes(m.state))&&<Empty>Aucun mandat correspondant.</Empty>}
    {(q.data??[]).filter(m=>showClosed||!["closed","archived"].includes(m.state)).map(m=><div key={m.id} className={box}>
      <div className="flex justify-between gap-2"><div><p className="text-xs text-slate-400">{m.code} · {m.priority} · {m.project_id?s.projects.find(p=>p.id===m.project_id)?.title??"Projet lié":"Direction générale"}</p><p className="font-medium">{m.title}</p></div><span className="text-xs text-slate-300">{stateLabel[m.state]}</span></div>
      <p className="text-sm whitespace-pre-wrap break-words">{m.expected}</p>
      <details className="text-sm"><summary className="cursor-pointer">Périmètre, autorisations, preuve</summary><p className="mt-2 whitespace-pre-wrap break-words">{m.scope}</p><p className="mt-2 whitespace-pre-wrap break-words">{m.authorization_notes||"Autorisations métier non renseignées."}</p><p className="mt-2 text-xs text-slate-400">{m.playbook_id?playbooks.find(p=>p.id===m.playbook_id)?.title??"Playbook lié":"Aucun Playbook choisi"} · {dateTime(m.updated_at)}</p>{m.run_id&&<p className="break-all text-xs">Exécution : {m.run_id}</p>}{m.closure_evidence&&<p className="whitespace-pre-wrap break-words">Preuve de clôture : {m.closure_evidence}</p>}</details>
      <div className="flex flex-wrap gap-2">
       {m.state==="ready"&&m.playbook_id&&backend.startMandate&&<button type="button" className="bz-btn bz-btn-primary" disabled={busy} onClick={()=>void execute(async()=>{const r=await backend.startMandate!(s.org.id,m.id);setMessage(r.run.created?String(r.run.missions)+" missions créées.":"Exécution existante retrouvée sans doublon.");})}>Lancer le Playbook</button>}
       {backend.setMandateState&&<button type="button" className={btn} onClick={()=>{setEditing(editing?.id===m.id?null:m);setNextState("blocked");}}>Modifier le statut</button>}
      </div>
      {m.run_id&&<RunControls orgId={s.org.id} runId={m.run_id} backend={backend}/>}
      {editing?.id===m.id&&<form className="space-y-3 border-t border-white/10 pt-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{await backend.setMandateState!(s.org.id,m.id,nextState,val(f,"reason"),val(f,"evidence"));setEditing(null);setMessage("Statut enregistré.");});}}>
       <Label text="Statut"><select className="bz-field" value={nextState} onChange={e=>setNextState(e.target.value as Exclude<MandateState,"running">)}><option value="ready">Prêt / à reprendre</option><option value="blocked">Bloqué</option><option value="closed">Clôturé</option><option value="archived">Archivé</option></select></Label>
       <Label text="Motif"><input name="reason" className="bz-field" required minLength={3} maxLength={2000}/></Label>{nextState==="closed"&&<Label text="Preuve de clôture"><textarea name="evidence" className="bz-field" required maxLength={4000}/></Label>}
       <p className="text-xs text-slate-400">Le statut est un suivi métier, pas un arrêt technique des opérations externes en cours. La clôture d’une exécution exige toutes ses missions validées.</p><button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer</button>
      </form>}
    </div>)}
    {(q.data??[]).length===200&&<Empty>Les 200 derniers mandats sont affichés.</Empty>}
  </>}
  <ErrorLine error={error}/>{message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}
 </div>
}
type MetricDraft={key:string;value:string;unit:string};
export function parseMetricRows(rows:MetricDraft[]):MetricValues{
 const out:MetricValues={};
 for(const m of rows){
  const key=m.key.trim(),unit=m.unit.trim(),v=m.value.trim();
  if(!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(key)||!unit||unit.length>30||Object.prototype.hasOwnProperty.call(out,key)||["__proto__","constructor","prototype"].includes(key))throw Error("Métriques invalides : identifiants uniques et unité obligatoire.");
  const number=v===""?null:Number(v);
  if(number!==null&&!Number.isFinite(number))throw Error("Valeur de métrique invalide.");
  out[key]={value:number,unit};
 }
 return out;
}
export function ProjectOperations({s,project,backend}:{s:Snapshot;project:Project;backend:Backend}){
 const qc=useQueryClient(),[tab,setTab]=useState<"mandates"|"sources"|"activity"|"tracking"|"finance"|"studio"|"growth">("mandates");
 const enabled=s.owner&&backend.mode==="live"&&!!backend.loadProjectOperations;
 const q=useQuery({queryKey:["axium-project-ops",backend.mode,backend.userId,s.org.id,project.id],enabled,queryFn:()=>backend.loadProjectOperations!(s.org.id,project.id)});
 const mandates=useMandates(s,backend,project.id);
 const [sourceForm,setSourceForm]=useState(false),[selectedSource,setSelectedSource]=useState<ProjectSource|null>(null);
 const [activityForm,setActivityForm]=useState(false),[kind,setKind]=useState<ActivityKind>("analysis");
 const [metricRows,setMetricRows]=useState<MetricDraft[]>([{key:"",value:"",unit:""}]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const request=useRef<{signature:string;key:string}|null>(null);
 async function execute(fn:()=>Promise<void>){setBusy(true);setError("");setMessage("");try{await fn();await qc.invalidateQueries({queryKey:["axium-project-ops",backend.mode,backend.userId,s.org.id,project.id]});}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 if(!enabled)return <Empty>Opérations du projet indisponibles dans ce mode.</Empty>;
 return <div className="space-y-3">
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 rounded-lg bg-white/[.04] p-1" role="tablist">{(["mandates","sources","activity","tracking","finance","studio","growth"] as const).filter(t=>(t!=="studio"||["studio","hybrid","internal"].includes(projectProfile(project).project_kind))&&(t!=="growth"||["growth","hybrid"].includes(projectProfile(project).project_kind))).map(t=><button key={t} role="tab" aria-selected={tab===t} type="button" className={"rounded-md px-2 py-2 text-xs "+(tab===t?"bg-white/10 text-white":"text-slate-400")} onClick={()=>{setTab(t);setError("");setMessage("");}}>{t==="mandates"?"Mandats":t==="sources"?"Sources":t==="tracking"?"Tracking":t==="finance"?"Contrats & finances":t==="studio"?"Production Studio":t==="growth"?"Pilotage Growth":"Résultats & preuves"}</button>)}</div>
  {tab==="growth"?<ProjectGrowth orgId={s.org.id} projectId={project.id} backend={backend}/>:tab==="studio"?<ProjectStudio s={s} projectId={project.id} backend={backend}/>:tab==="mandates"?<MandatePanel s={s} backend={backend} project={project}/>:tab==="tracking"?<ProjectTracking orgId={s.org.id} projectId={project.id} backend={backend}/>:tab==="finance"?<ProjectFinance orgId={s.org.id} projectId={project.id} backend={backend}/>:q.isPending?<Empty>Chargement des données…</Empty>:q.isError?<QueryError retry={()=>void q.refetch()}/>:tab==="sources"?<>
   <div className="flex items-center justify-between gap-2"><Empty>Association exacte des sources au dossier, distincte de l’état de connexion API.</Empty>{backend.saveProjectSource&&<button type="button" className={btn} onClick={()=>{setSelectedSource(null);setSourceForm(!sourceForm);}}>Source +</button>}</div>
   {sourceForm&&<form key={selectedSource?.id??"new"} className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
    await backend.saveProjectSource!(s.org.id,project.id,{provider:val(f,"provider"),external_account_id:val(f,"account"),label:val(f,"label"),state:val(f,"state") as ProjectSourceState,verification_ref:val(f,"verification"),reason:val(f,"reason")});setSourceForm(false);setSelectedSource(null);setMessage("Association enregistrée, sans appel externe.");
   });}}>
    <Label text="Fournisseur (identifiant)"><input name="provider" className="bz-field" required pattern="[a-z][a-z0-9_]{0,63}" placeholder="google_ads" defaultValue={selectedSource?.provider??""} readOnly={!!selectedSource}/></Label>
    <Label text="ID exact du compte ou de la propriété"><input name="account" className="bz-field" required maxLength={400} defaultValue={selectedSource?.external_account_id??""} readOnly={!!selectedSource}/></Label>
    <Label text="Nom de la source"><input name="label" className="bz-field" required maxLength={200} defaultValue={selectedSource?.label??""}/></Label>
    <Label text="Statut de l’association"><select name="state" className="bz-field" defaultValue={selectedSource?.state??"declared"}><option value="declared">Déclarée / à vérifier</option><option value="verified">Confirmée par la direction</option><option value="revoked">Révoquée</option></select></Label>
    <Label text="Référence de preuve de l’association"><input name="verification" className="bz-field" maxLength={2000} defaultValue={selectedSource?.verification_ref??""}/></Label>
    <Label text="Motif"><input name="reason" className="bz-field" required minLength={3} maxLength={2000}/></Label><p className="text-xs text-slate-400">Ne saisir aucun jeton, mot de passe ou secret. La confirmation nécessite une preuve d’association ; elle ne prouve pas une connexion en ligne.</p>
    <div className="flex gap-2"><button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer</button><button type="button" className={btn} onClick={()=>setSourceForm(false)}>Annuler</button></div>
   </form>}
   {!q.data?.sources.length&&<Empty>Aucune association enregistrée. Sources non connectées ou non rapprochées.</Empty>}
   {q.data?.sources.map(v=><div key={v.id} className={box}><div className="flex justify-between gap-2"><p className="font-medium">{v.label}</p><span className="text-xs">{sourceLabel[v.state]}</span></div><p className="break-all text-xs text-slate-400">{v.provider} · {v.external_account_id}</p>{v.verification_ref&&<p className="break-words text-xs">Preuve : {v.verification_ref}</p>}{v.verified_at&&<p className="text-xs text-slate-400">Confirmée : {dateTime(v.verified_at)}</p>}{backend.saveProjectSource&&<button type="button" className={btn} onClick={()=>{setSelectedSource(v);setSourceForm(true);}}>Modifier l’association</button>}</div>)}
  </>:<>
   <div className="flex items-center justify-between gap-2"><Empty>Résultats enregistrés avec leur provenance, période, auteur et preuve. Une déclaration n'est pas une validation.</Empty>{backend.recordProjectActivity&&<button type="button" className={btn} onClick={()=>setActivityForm(!activityForm)}>Résultat +</button>}</div>
   {activityForm&&<form className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
    const metrics=kind==="performance"?parseMetricRows(metricRows):{};
    const input={source_id:optional(f,"source"),mandate_id:optional(f,"mandate"),kind,title:val(f,"title"),body:val(f,"body"),evidence_ref:val(f,"evidence"),period_start:optional(f,"start"),period_end:optional(f,"end"),metrics,reason:val(f,"reason")};
    const signature=JSON.stringify(input);if(request.current?.signature!==signature)request.current={signature,key:crypto.randomUUID()};
    await backend.recordProjectActivity!(s.org.id,project.id,{...input,request_key:request.current.key});request.current=null;setActivityForm(false);setMetricRows([{key:"",value:"",unit:""}]);setMessage("Résultat enregistré dans le dossier.");
   });}}>
    <Label text="Type"><select className="bz-field" value={kind} onChange={e=>setKind(e.target.value as ActivityKind)}>{Object.entries(activityLabel).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></Label>
    <Label text="Titre"><input name="title" className="bz-field" required maxLength={200}/></Label><Label text="Résultat / analyse"><textarea name="body" className="bz-field" required maxLength={10000}/></Label>
    <Label text="Source"><select key={kind} name="source" className="bz-field" required={kind==="performance"}><option value="">Non renseignée</option>{q.data?.sources.filter(v=>kind==="performance"?v.state==="verified":v.state!=="revoked").map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</select></Label>
    <Label text="Mandat lié"><select name="mandate" className="bz-field"><option value="">Aucun</option>{mandates.data?.map(m=><option key={m.id} value={m.id}>{m.code} · {m.title}</option>)}</select></Label>
    <div className="grid grid-cols-2 gap-2"><Label text="Début période"><input name="start" type="date" className="bz-field" required={kind==="performance"}/></Label><Label text="Fin période"><input name="end" type="date" className="bz-field" required={kind==="performance"}/></Label></div>
    {kind==="performance"&&<div className="space-y-2"><p className="text-sm font-medium">Indicateurs</p>{metricRows.map((m,i)=><div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-1"><Label text="Code"><input aria-label={"Code métrique "+(i+1)} className="bz-field min-w-0" value={m.key} required onChange={e=>setMetricRows(rows=>rows.map((r,j)=>i===j?{...r,key:e.target.value}:r))}/></Label><Label text="Valeur"><input aria-label={"Valeur métrique "+(i+1)} type="number" step="any" className="bz-field min-w-0" value={m.value} onChange={e=>setMetricRows(rows=>rows.map((r,j)=>i===j?{...r,value:e.target.value}:r))}/></Label><Label text="Unité"><input className="bz-field min-w-0" value={m.unit} required onChange={e=>setMetricRows(rows=>rows.map((r,j)=>i===j?{...r,unit:e.target.value}:r))}/></Label><button type="button" className={btn} disabled={metricRows.length===1} onClick={()=>setMetricRows(rows=>rows.filter((_,j)=>j!==i))} aria-label="Supprimer l'indicateur">−</button></div>)}<p className="text-xs text-slate-400">Valeur vide = donnée indisponible, jamais remplacée par zéro.</p><button type="button" className={btn} onClick={()=>setMetricRows(rows=>[...rows,{key:"",value:"",unit:""}])}>Indicateur +</button></div>}
    <Label text="Référence de preuve"><input name="evidence" className="bz-field" required maxLength={4000}/></Label><Label text="Motif"><input name="reason" className="bz-field" required minLength={3} maxLength={2000}/></Label>
    <button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer le résultat</button>
   </form>}
   {!q.data?.activity.length&&<Empty>Aucun résultat enregistré. Aucune performance ne peut être déduite.</Empty>}
   {q.data?.activity.map(v=><div key={v.id} className={box}><div className="flex justify-between gap-2"><p className="font-medium">{v.title}</p><span className="text-xs text-slate-300">{activityLabel[v.kind]}</span></div><p className="text-xs text-slate-400">{v.period_start?("Période : "+v.period_start+" – "+v.period_end+" · "):""}Enregistré : {dateTime(v.recorded_at)}</p><p className="text-sm whitespace-pre-wrap break-words">{v.body}</p>
    {Object.keys(v.metrics??{}).length>0&&<dl className="grid grid-cols-2 gap-2">{Object.entries(v.metrics).map(([key,m])=><div key={key} className="rounded border border-white/10 p-2"><dt className="break-words text-xs text-slate-400">{key}</dt><dd className="text-sm font-semibold tabular-nums">{m.value===null?"Indisponible":m.value.toLocaleString("fr-FR")+" "+m.unit}</dd></div>)}</dl>}
    <p className="break-words text-xs text-slate-400">Source : {v.source_id?q.data?.sources.find(x=>x.id===v.source_id)?.label??v.source_id:"Non renseignée"} · Auteur : {v.recorded_by}</p><p className="break-words text-xs">Preuve : {v.evidence_ref}</p></div>)}
   {(q.data?.activity.length??0)===200&&<Empty>Les 200 derniers résultats sont affichés.</Empty>}
  </>}
  <ErrorLine error={error}/>{message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}
 </div>
}
