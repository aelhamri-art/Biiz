import { useState,useRef } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { STUDIO_FIELDS,STUDIO_CRITERIA,type Backend,type StudioInput,type StudioCheckInput } from "./backend";
import { BUILD_KINDS,KIND_LABEL } from "@/lib/loukas";
import { Label, ErrorLine,errorText } from "./primitives";
import type { Snapshot } from "@/lib/bizos";
import { safeTrackingDestination } from "@/lib/tracking-redirect";
const field="bz-field",btn="bz-btn",box="rounded-xl border border-white/10 p-3 space-y-3";
const v=(f:FormData,k:string)=>String(f.get(k)??"").trim(),opt=(f:FormData,k:string)=>v(f,k)||null;
export function ProjectStudio({s,projectId,backend}:{s:Snapshot;projectId:string;backend:Backend}){
 const org=s.org.id,qc=useQueryClient(),key=["axium-studio-dossier",backend.mode,backend.userId,org,projectId];
 const enabled=s.owner&&backend.mode==="live"&&!!backend.getProjectStudio;
 const q=useQuery({queryKey:key,enabled,queryFn:()=>backend.getProjectStudio!(org,projectId)});
 const sources=useQuery({queryKey:["axium-project-ops",backend.mode,backend.userId,org,projectId],enabled:enabled&&!!backend.loadProjectOperations,queryFn:()=>backend.loadProjectOperations!(org,projectId)});
 const mandates=useQuery({queryKey:["axium-mandates",backend.mode,backend.userId,org,projectId],enabled:enabled&&!!backend.listMandates,queryFn:()=>backend.listMandates!(org,projectId)});
 const [edit,setEdit]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[msg,setMsg]=useState(""),[check,setCheck]=useState(""),[qualify,setQualify]=useState(false);
 const req=useRef<{sig:string,id:string}|null>(null);
 async function execute(fn:()=>Promise<void>){setBusy(true);setError("");setMsg("");try{await fn();await Promise.all([qc.invalidateQueries({queryKey:key}),qc.invalidateQueries({queryKey:["axium-studio",backend.mode,backend.userId,org]})]);}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 if(!enabled)return <p className="text-sm text-slate-400">Dossier Studio indisponible.</p>;
 if(q.isPending)return <p className="text-sm">Lecture du dossier Studio…</p>;
 if(q.isError)return <div role="alert" className="text-sm text-red-300">Lecture impossible ; ne pas assimiler à un dossier inexistant. <button className={btn} type="button" onClick={()=>void q.refetch()}>Réessayer</button></div>;
 const d=q.data?.dossier,project=s.projects.find(p=>p.id===projectId),current=q.data?.current_checks??[];
 const validMandates=(mandates.data??[]).filter(m=>s.sops.some(p=>p.id===m.playbook_id&&p.version===2&&/^PB-0[13] — /.test(p.title)));
 const repos=(sources.data?.sources??[]).filter(x=>x.provider==="github"&&x.state==="verified");
 return <div className="space-y-3">
 <div className="flex items-start justify-between gap-2"><div><p className="font-medium">Production logicielle</p><p className="text-xs text-slate-400">{d?("Révision "+d.studio_revision+" · "+d.stage):"Dossier non initialisé"}</p></div>{backend.saveProjectStudio&&<button className={btn} type="button" onClick={()=>setEdit(!edit)}>{d?"Modifier / nouveau candidat":"Initialiser"}</button>}</div>
 <p className="text-xs text-slate-400">Toute nouvelle révision invalide la qualification courante et conserve les preuves précédentes. Aucun déploiement automatique.</p>
 {edit&&<form key={String(d?.studio_revision??0)} className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
  const data:Record<string,string>={};for(const [k] of STUDIO_FIELDS){data[k]=v(f,k);}
  const url=opt(f,"url");if(url&&safeTrackingDestination(url).protocol!=="https:")throw Error("HTTPS requis.");
  await backend.saveProjectStudio!(org,projectId,d?.studio_revision??0,{kind:v(f,"kind") as StudioInput["kind"],brief:v(f,"brief"),stage:v(f,"stage") as StudioInput["stage"],studio_data:data,repository_source_id:opt(f,"repo"),mandate_id:opt(f,"mandate"),candidate_sha:opt(f,"sha"),live_url:url,deployment_ref:v(f,"deployment")},v(f,"reason"));
  setEdit(false);setMsg("Dossier versionné.");
 });}}>
 <Label text="Type"><select name="kind" className={field} defaultValue={d?.kind??"webapp"}>{BUILD_KINDS.map(k=><option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></Label>
 <Label text="Brief"><textarea name="brief" className={field} maxLength={8000} defaultValue={d?.brief??project?.outcome??""} required/></Label>
 <Label text="Étape de travail"><select name="stage" className={field} defaultValue={d?.stage==="en_ligne"?"recette":d?.stage??"cadrage"}><option value="cadrage">Cadrage</option><option value="construction">Construction</option><option value="recette">Recette</option></select></Label>
 {STUDIO_FIELDS.map(([k,label])=><Label key={k} text={label}><textarea name={k} className={field} maxLength={4000} defaultValue={d?.studio_data?.[k]??""}/></Label>)}
 <Label text="Dépôt GitHub confirmé dans Sources"><select name="repo" className={field} defaultValue={d?.repository_source_id??""}><option value="">Non renseigné</option>{repos.map(x=><option key={x.id} value={x.id}>{x.label} · {x.external_account_id}</option>)}</select></Label>
 <Label text="Mandat PB-01 / PB-03"><select name="mandate" className={field} defaultValue={d?.mandate_id??""}><option value="">Non renseigné</option>{validMandates.map(m=><option key={m.id} value={m.id}>{m.code} · {m.title}</option>)}</select></Label>
 {(sources.isError||mandates.isError)&&<p className="text-xs text-red-300">Sources ou mandats indisponibles.</p>}
 <Label text="SHA exact"><input name="sha" className={field} pattern="[0-9a-f]{40}|[0-9a-f]{64}" defaultValue={d?.candidate_sha??""}/></Label>
 <Label text="URL HTTPS du candidat"><input name="url" type="url" className={field} defaultValue={d?.live_url??""} maxLength={500}/></Label>
 <Label text="Preuve de déploiement"><input name="deployment" className={field} defaultValue={d?.deployment_ref??""} maxLength={2000}/></Label>
 <Label text="Motif"><input name="reason" className={field} required minLength={3} maxLength={2000}/></Label>
 <p className="text-xs text-slate-400">Références et preuves uniquement ; ne pas enregistrer de secrets.</p>
 <button className="bz-btn bz-btn-primary" type="submit" disabled={busy||sources.isPending||mandates.isPending||sources.isError||mandates.isError}>Enregistrer la révision</button>
 </form>}
 {d&&<>
 <div className={box}><p className="text-sm whitespace-pre-wrap">{d.brief}</p>{STUDIO_FIELDS.map(([k,label])=><details key={k}><summary className="text-sm cursor-pointer">{label}</summary><p className="text-xs whitespace-pre-wrap break-words">{d.studio_data?.[k]||"Non renseigné"}</p></details>)}
 <p className="text-xs break-all">Candidat : {d.candidate_sha||"Aucun SHA"}</p><p className="text-xs break-all">Déploiement : {d.live_url||"Non renseigné"}</p><p className="text-xs break-all">Preuve : {d.deployment_ref||"Non renseignée"}</p>
 <p className="text-xs text-slate-400">{d.qualified_at?"Qualification attestée le "+new Date(d.qualified_at).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Non qualifié."} Les preuves externes doivent être contrôlées ; cette interface ne vérifie pas automatiquement le dépôt ou le site.</p></div>
 <div className={box}><p className="font-medium">Recette du candidat</p>
 {STUDIO_CRITERIA.map(([k,label])=>{const c=current.find(x=>x.criterion===k);return <div key={k} className="border-t border-white/10 pt-2"><div className="flex justify-between gap-2 text-sm"><span>{label}</span><span>{c?.status??"NON EXÉCUTÉ"}</span></div>{c&&<details className="text-xs"><summary className="cursor-pointer">Résultat et preuve</summary><p className="whitespace-pre-wrap">{c.actual}</p><p className="break-all">{c.evidence_ref}</p><p>Observé le {new Date(c.observed_at).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p></details>}{d.candidate_sha&&backend.recordStudioCheck&&<button type="button" className={btn+" mt-1"} onClick={()=>setCheck(check===k?"":k)}>Consigner un test</button>}</div>;})}
 {check&&<form key={check} className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
  const input={criterion:check,status:v(f,"status") as StudioCheckInput["status"],expected:v(f,"expected"),actual:v(f,"actual"),evidence_ref:v(f,"evidence"),observed_at:new Date(v(f,"observed")).toISOString()};
  const sig=JSON.stringify(input);if(req.current?.sig!==sig)req.current={sig,id:crypto.randomUUID()};
  await backend.recordStudioCheck!(org,projectId,d.studio_revision,{...input,request_id:req.current.id});req.current=null;setCheck("");setMsg("Résultat enregistré.");
 });}}>
 <Label text="Résultat"><select name="status" className={field}><option>BLOCKED</option><option>FAIL</option><option>PASS</option></select></Label>
 <Label text="Attendu"><textarea name="expected" className={field} required maxLength={2000}/></Label><Label text="Obtenu"><textarea name="actual" className={field} required maxLength={4000}/></Label>
 <Label text="Preuve"><input name="evidence" className={field} required maxLength={2000}/></Label><Label text="Date observée (heure de l'appareil)"><input name="observed" type="datetime-local" className={field} required/></Label>
 <button className="bz-btn bz-btn-primary" type="submit" disabled={busy}>Consigner le résultat</button>
 </form>}
 {backend.qualifyProjectStudio&&d.stage==="recette"&&<button className={btn} type="button" onClick={()=>setQualify(!qualify)}>Demander la qualification</button>}
 {qualify&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{await backend.qualifyProjectStudio!(org,projectId,d.studio_revision,v(f,"reason"));setQualify(false);setMsg("Qualification attestée et journalisée.");});}}>
 <p className="text-xs">Exige les six contrôles PASS, les preuves du candidat et le Playbook validé. Ne publie pas l'application.</p><Label text="Motif et contrôle indépendant réalisé"><textarea name="reason" className={field} required minLength={3} maxLength={2000}/></Label><button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Attester la qualification</button></form>}
 <details><summary className="text-sm cursor-pointer">Historique des contrôles ({q.data?.checks.length??0} derniers)</summary>{q.data?.checks.map(c=><p className="text-xs py-1 break-words" key={c.id}>R{c.revision} · {c.criterion} · {c.status} · {c.evidence_ref}</p>)}</details></div>
 </>}
 <ErrorLine error={error}/>{msg&&<p role="status" className="text-sm text-emerald-300">{msg}</p>}
 </div>;
}
