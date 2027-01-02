import { useState,useRef } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { safeTrackingDestination } from "@/lib/tracking-redirect";
import { SOURCES,slugify } from "@/lib/utm";
import type { Backend,ProjectTrackingLink } from "./backend";
import { Label, ErrorLine,errorText } from "./primitives";

const field="bz-field",btn="bz-btn";
const v=(f:FormData,k:string)=>String(f.get(k)??"").trim();
export function ProjectTracking({orgId,projectId,backend}:{orgId:string;projectId:string;backend:Backend}){
 const qc=useQueryClient();
 const key=["axium-tracking",backend.mode,backend.userId,orgId,projectId];
 const q=useQuery({queryKey:key,enabled:backend.mode==="live"&&!!backend.listProjectTracking,queryFn:()=>backend.listProjectTracking!(orgId,projectId)});
 const [source,setSource]=useState(""),[campaign,setCampaign]=useState(""),[create,setCreate]=useState(false),[editing,setEditing]=useState<ProjectTrackingLink|null>(null);
 const [preset,setPreset]=useState(SOURCES[0]!.label),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[qr,setQr]=useState<{code:string;data:string}|null>(null);
 const req=useRef<{signature:string;id:string}|null>(null);
 const selected=q.data?.sources.find(s=>s.id===source);
 const camp=selected?.campaigns.find(c=>c.id===campaign);
 const picked=SOURCES.find(s=>s.label===preset)!;
 async function execute(fn:()=>Promise<void>){setBusy(true);setError("");setMessage("");try{await fn();await qc.invalidateQueries({queryKey:key});}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 async function showQr(l:ProjectTrackingLink){try{setQr({code:l.code,data:await QRCode.toDataURL(new URL("/r/"+l.code,window.location.origin).href,{width:640,margin:2})});}catch(e){setError(errorText(e));}}
 async function copy(l:ProjectTrackingLink){try{await navigator.clipboard.writeText(new URL("/r/"+l.code,window.location.origin).href);setMessage("Lien copié.");}catch(e){setError(errorText(e));}}
 if(backend.mode!=="live"||!backend.listProjectTracking)return <p className="text-sm text-slate-400">Tracking non disponible dans ce mode.</p>;
 if(q.isPending)return <p className="text-sm">Lecture du registre de tracking…</p>;
 if(q.isError)return <div role="alert" className="space-y-2 text-sm text-red-300">Lecture impossible ; ne pas assimiler cette erreur à zéro clic.<button type="button" className={btn} onClick={()=>void q.refetch()}>Réessayer</button></div>;
 return <div className="space-y-3">
 <p className="text-sm text-slate-300">Liens natifs · mêmes redirections et compteurs que Growth. Les événements navigateur ne prouvent pas une vente ni une commission.</p>
 {!q.data?.sources.length&&<p className="text-xs text-slate-400">Pour créer un lien, associer dans Sources un espace marketing existant (fournisseur axium_workspace, ID exact du workspace, preuve d’association confirmée). Seuls les espaces dont tu es propriétaire sont proposés.</p>}
 {!!q.data?.sources.length&&backend.createProjectTracking&&<button type="button" className={btn} onClick={()=>{setCreate(!create);setEditing(null);}}>Nouveau lien +</button>}
 {create&&<form className="space-y-3 rounded-xl border border-white/10 p-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
  if(!selected||!camp)throw Error("Choisis un espace et sa campagne.");
  const input={source_id:source,campaign_id:campaign,name:v(f,"name"),destination_url:safeTrackingDestination(v(f,"dest")).href,utm_source:picked.source,utm_medium:picked.medium,utm_campaign:slugify(camp.name),utm_content:slugify(v(f,"content"))||null};
  const sig=JSON.stringify(input);if(req.current?.signature!==sig)req.current={signature:sig,id:crypto.randomUUID()};
  await backend.createProjectTracking!(orgId,projectId,{...input,request_id:req.current.id});req.current=null;setCreate(false);setMessage("Lien créé dans le dossier et l’espace marketing.");
 });}}>
 <Label text="Espace marketing"><select className={field} required value={source} onChange={e=>{setSource(e.target.value);setCampaign("");}}><option value="">Choisir</option>{q.data?.sources.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></Label>
 <Label text="Campagne"><select className={field} required value={campaign} onChange={e=>setCampaign(e.target.value)}><option value="">Choisir</option>{selected?.campaigns.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>
 {selected&&!selected.campaigns.length&&<p className="text-xs text-slate-400">Aucune campagne dans cet espace. Crée-la depuis Growth avant de rattacher le lien.</p>}
 <Label text="Nom"><input name="name" className={field} required maxLength={200}/></Label>
 <Label text="Destination publique HTTP(S)"><input name="dest" type="url" className={field} required maxLength={4096}/></Label>
 <Label text="Canal"><select className={field} value={preset} onChange={e=>setPreset(e.target.value)}>{SOURCES.map(s=><option key={s.label}>{s.label}</option>)}</select></Label>
 <Label text="Variante UTM"><input name="content" className={field} maxLength={120}/></Label>
 <p className="text-xs break-words text-slate-400">{picked.source} · {picked.medium} · {camp?slugify(camp.name):"campagne à choisir"}</p>
 <button type="submit" className="bz-btn bz-btn-primary" disabled={busy||!camp}>Créer le lien</button>
 </form>}
 {!q.data?.links.length&&<p className="text-sm text-slate-400">Aucun lien rattaché à ce dossier.</p>}
 {q.data?.links.map(l=><div key={l.id} className="space-y-2 rounded-xl border border-white/10 p-3">
  <p className="font-medium">{l.name}</p><p className="text-xs break-all text-slate-400">{l.destination_url}</p>
  <div className="grid grid-cols-3 gap-1 text-xs"><div>Clics<br/>{l.clicks}</div><div>Événements lead<br/>{l.lead_events}</div><div>Événements achat<br/>{l.purchase_events}</div></div>
  <p className="text-xs break-words text-slate-400">{l.utm_source} · {l.utm_medium} · {l.utm_campaign} · {l.source_state}</p>
  {l.archived_at&&<p className="text-xs text-slate-400">Archivé dans Growth ; la redirection reste active.</p>}
  <div className="flex flex-wrap gap-2"><button type="button" className={btn} onClick={()=>void copy(l)}>Copier</button><button type="button" className={btn} onClick={()=>void showQr(l)}>QR</button><a className={btn} href={"/r/"+l.code} target="_blank" rel="noopener noreferrer">Ouvrir (compte un clic)</a>{backend.updateProjectTracking&&l.source_state==="verified"&&<button type="button" className={btn} onClick={()=>{setEditing(editing?.id===l.id?null:l);setCreate(false);}}>Modifier</button>}</div>
  {qr?.code===l.code&&<div className="space-y-2"><img className="w-40 rounded bg-white" src={qr.data} alt={"QR "+l.name}/><a className={btn} href={qr.data} download={"qr-"+l.code+".png"}>Enregistrer PNG</a><button type="button" className={btn} onClick={()=>setQr(null)}>Fermer</button></div>}
  {editing?.id===l.id&&<form className="space-y-2 border-t border-white/10 pt-2" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
   await backend.updateProjectTracking!(orgId,projectId,l.id,{name:v(f,"name"),destination_url:safeTrackingDestination(v(f,"dest")).href,utm_source:slugify(v(f,"src")),utm_medium:slugify(v(f,"medium")),utm_campaign:slugify(v(f,"camp")),utm_content:slugify(v(f,"content"))||null},v(f,"reason"));
   setEditing(null);setMessage("Lien modifié, code et QR conservés.");
  });}}>
   <Label text="Nom"><input name="name" className={field} defaultValue={l.name} required/></Label><Label text="Destination"><input name="dest" type="url" className={field} defaultValue={l.destination_url} required/></Label>
   <Label text="UTM source"><input name="src" className={field} defaultValue={l.utm_source} required/></Label><Label text="UTM medium"><input name="medium" className={field} defaultValue={l.utm_medium} required/></Label><Label text="UTM campagne"><input name="camp" className={field} defaultValue={l.utm_campaign} required/></Label><Label text="UTM contenu"><input name="content" className={field} defaultValue={l.utm_content??""}/></Label>
   <Label text="Motif"><input name="reason" className={field} minLength={3} maxLength={2000} required/></Label><p className="text-xs text-slate-400">Les paramètres changent pour les prochains clics. L’historique n'est pas réécrit.</p>
   <button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer</button>
  </form>}
 </div>)}
 {q.data?.read_at&&<p className="text-xs text-slate-400">Compteurs cumulés depuis la création · lecture : {new Date(q.data.read_at).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p>}
 <button type="button" className={btn} onClick={()=>void q.refetch()} disabled={q.isFetching}>Actualiser les compteurs</button>
 <ErrorLine error={error}/>{message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}
 </div>;
}
