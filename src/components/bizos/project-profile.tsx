import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PROJECT_FIELDS,PROJECT_KINDS,PROJECT_STATES,PROJECT_KIND_LABEL,PROJECT_STATE_LABEL,projectProfile,projectPlaybooks,type Project,type ProjectProfile,type ProjectKind,type ProjectState } from "@/lib/bizos";
import type { Backend } from "./backend";
import { Label, ErrorLine, errorText } from "./primitives";

export function readProjectProfile(f:FormData):ProjectProfile {
 const kind=String(f.get("project_kind")??"unclassified") as ProjectKind;
 const state=String(f.get("project_state")??"unreviewed") as ProjectState;
 if(!PROJECT_KINDS.includes(kind)||!PROJECT_STATES.includes(state))throw new Error("Configuration invalide.");
 const config:ProjectProfile["project_config"]={};
 for(const [key] of PROJECT_FIELDS){const value=String(f.get(key)??"").trim();if(value)config[key]=value;}
 return {project_kind:kind,project_state:state,client_label:String(f.get("client_label")??"").trim(),project_config:config};
}
export function ProjectProfileFields({project}:{project?:Project}) {
 const p=projectProfile(project??{});
 return <fieldset className="space-y-3 rounded-xl border border-white/10 p-3">
  <legend className="px-1 text-sm font-medium">Configuration métier</legend>
  <div className="grid gap-3 sm:grid-cols-2">
   <Label text="Pôle / type de prestation"><select name="project_kind" className="bz-field" defaultValue={p.project_kind}>{PROJECT_KINDS.map(k=><option key={k} value={k}>{PROJECT_KIND_LABEL[k]}</option>)}</select></Label>
   <Label text="Statut du dossier"><select name="project_state" className="bz-field" defaultValue={p.project_state}>{PROJECT_STATES.map(k=><option key={k} value={k}>{PROJECT_STATE_LABEL[k]}</option>)}</select></Label>
  </div>
  <Label text="Client déclaré"><input name="client_label" className="bz-field" maxLength={200} defaultValue={p.client_label}/></Label>
  {PROJECT_FIELDS.map(([key,label])=><Label key={key} text={label}><textarea name={key} className="bz-field" maxLength={2000} rows={2} defaultValue={p.project_config[key]??""}/></Label>)}
  <p className="text-xs text-slate-400">Déclarations métier, pas de connexion vérifiée. Ne saisis aucun mot de passe, jeton ou secret. Les autorisations déclarées ne modifient pas les droits techniques.</p>
 </fieldset>;
}
export function ProjectDossier({project,backend,owner}:{project:Project;backend:Backend;owner:boolean}) {
 const p=projectProfile(project),qc=useQueryClient();
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const missing=PROJECT_FIELDS.filter(([key])=>!p.project_config[key]).map(([,label])=>label);
 const suggested=projectPlaybooks(p.project_kind);
 return <section className="space-y-3 rounded-xl border border-white/15 p-3">
  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-base font-semibold">{project.title}</h3><p className="text-xs text-slate-400">{PROJECT_KIND_LABEL[p.project_kind]} · {PROJECT_STATE_LABEL[p.project_state]} · {p.client_label||"Client non renseigné"}</p></div>
  {owner&&backend.mode==="live"&&backend.configureProject&&<button type="button" className="bz-btn" onClick={()=>{setEditing(!editing);setError("");}}>{editing?"Annuler":"Configurer le dossier"}</button>}</div>
  <p className="text-sm text-slate-300">{project.outcome}</p>
  {project.configured_at&&<p className="text-xs text-slate-400">Configuration actualisée le {new Date(project.configured_at).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p>}
  {editing?<form key={project.id+":"+project.profile_revision} className="space-y-3" onSubmit={async e=>{
   e.preventDefault(); const f=new FormData(e.currentTarget);setBusy(true);setError("");
   try{await backend.configureProject!(project.org_id,project,readProjectProfile(f),String(f.get("reason")??"").trim());await qc.invalidateQueries({queryKey:["bizos-snapshot",backend.mode+":"+backend.userId]});setEditing(false);}
   catch(err){setError(errorText(err));}finally{setBusy(false);}
  }}><ProjectProfileFields project={project}/><Label text="Motif de la modification"><input name="reason" className="bz-field" required maxLength={2000}/></Label><ErrorLine error={error}/><button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer la configuration</button></form>:
  <><details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-sm">Configuration et engagements</summary><dl className="mt-3 grid gap-3 sm:grid-cols-2">{PROJECT_FIELDS.filter(([key])=>p.project_config[key]).map(([key,label])=><div key={key}><dt className="text-xs text-slate-400">{label}</dt><dd className="whitespace-pre-wrap break-words text-sm">{p.project_config[key]}</dd></div>)}</dl></details>
  <div className="rounded-lg bg-white/[.04] p-3 text-xs text-slate-300"><p>Playbook proposé : {suggested.length?suggested.join(", "):"À déterminer après qualification"}. Proposition uniquement ; aucun lancement automatique.</p>{missing.length>0&&<p className="mt-1">À renseigner : {missing.join(", ")}.</p>}</div></>}
 </section>;
}
