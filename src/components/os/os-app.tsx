import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { dailyFocus, localDate, canTransition, POLES, type Mission, type MissionStatus } from "@/lib/os";

// Use the shared authenticated session. Regenerate database types after staging migration.
const db = supabase as unknown as SupabaseClient;
type Org = { id: string; name: string; owner_id: string };
type Goal = { id: string; title: string; metric: string; due_on: string | null };
type Project = { id: string; title: string; outcome: string; goal_id: string | null; due_on: string | null };
type Sop = { id: string; title: string; pole: string; steps: string; version: number };
type Member = { user_id: string; pole: string };
type InboxItem = { id: string; body: string; created_at: string };
type Tab = "Aujourd'hui" | "Objectifs" | "Procédures" | "Équipe" | "Boîte de réception";
const input = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
const button = "rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50";
const outline = "rounded-lg border px-3 py-2 text-sm disabled:opacity-50";
const panel = "rounded-xl border bg-card p-4 sm:p-5";
const statuses: Record<MissionStatus,string> = {todo:"À faire",doing:"En cours",blocked:"Bloquée",submitted:"À valider",done:"Validée"};
const text = (f: FormData,k: string) => String(f.get(k) ?? "").trim();
const optional = (f: FormData,k: string) => text(f,k) || null;
async function rows<T>(table: string, org?: string): Promise<T[]> {
  const q = db.from(table).select("*");
  const {data,error} = await (org ? q.eq("org_id",org) : q).order("created_at",{ascending:false}).limit(500);
  if(error) throw error;
  return (data ?? []) as T[];
}
async function insert(table:string, values:Record<string,unknown>) {
  const {error}=await db.from(table).insert(values);
  if(error) throw error;
}
function Field({label,children}:{label:string;children:ReactNode}) {
  return <label className="block space-y-1 text-sm"><span>{label}</span>{children}</label>;
}
function Pole() { return <select name="pole" className={input}>{POLES.map(p=><option key={p}>{p}</option>)}</select>; }
function CaptureForm({title,children,onSave}:{title:string;children:ReactNode;onSave:(f:FormData)=>Promise<void>}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form=e.currentTarget; const f=new FormData(form);
    setBusy(true);setError("");
    try { await onSave(f);form.reset(); } catch(err) {setError(err instanceof Error?err.message:String((err as {message?:string})?.message ?? "Enregistrement impossible."));} finally {setBusy(false);}
  }
  return <form onSubmit={submit} className={panel+" space-y-3"}><h2 className="font-semibold">{title}</h2>{children}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<button className={button} disabled={busy}>{busy?"Enregistrement…":"Enregistrer"}</button></form>;
}
function MissionCard({m,owner,sop,onChange}:{m:Mission;owner:boolean;sop?:Sop;onChange:(m:Mission,to:MissionStatus,evidence:string,blocker:string)=>Promise<void>}) {
  const [evidence,setEvidence]=useState(m.evidence),[blocker,setBlocker]=useState(m.blocker),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function change(to:MissionStatus) {setBusy(true);setError("");try {await onChange(m,to,to==="done"?m.evidence:evidence,to==="done"?m.blocker:blocker);}catch(err){setError(String((err as {message?:string})?.message??"Modification impossible."));}finally{setBusy(false);}}
  const action=(to:MissionStatus,label:string)=><button type="button" className={outline} disabled={busy||!canTransition(m.status,to,owner,evidence,blocker)} onClick={()=>void change(to)}>{label}</button>;
  return <article className={panel+" space-y-3"}><div className="flex flex-wrap gap-2 text-xs text-muted-foreground"><span>{m.priority} · {m.pole}</span><span>{statuses[m.status]}</span>{m.due_on&&<span>Échéance {m.due_on}</span>}</div><h3 className="font-semibold">{m.title}</h3><p className="whitespace-pre-wrap text-sm">Résultat attendu : {m.expected}</p>
  {sop&&<details className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer">Procédure : {sop.title} · v{sop.version}</summary><p className="mt-2 whitespace-pre-wrap">{sop.steps}</p></details>}
  {m.status==="submitted"||m.status==="done"?<><p className="whitespace-pre-wrap text-sm">Preuve : {m.evidence}</p>{owner&&<div className="flex flex-wrap gap-2">{m.status==="submitted"&&action("done","Valider")}{action("todo","Rouvrir")}</div>}</>:<>
  {m.status==="blocked"&&<p className="text-sm">Blocage : {m.blocker}</p>}
  <div className="flex flex-wrap gap-2">{(m.status==="todo"||m.status==="blocked")&&action("doing",m.status==="blocked"?"Reprendre":"Commencer")}</div>
  <Field label="Preuve de réalisation"><textarea className={input} value={evidence} maxLength={10000} onChange={e=>setEvidence(e.target.value)} placeholder="Lien ou compte rendu vérifiable"/></Field>{action("submitted","Soumettre à validation")}
  {m.status!=="blocked"&&<><Field label="Motif de blocage"><input className={input} maxLength={5000} value={blocker} onChange={e=>setBlocker(e.target.value)} placeholder="Ce qui manque pour avancer"/></Field>{action("blocked","Signaler le blocage")}</>}
  </>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</article>;
}
export function OsApp({userId}:{userId:string}) {
  const qc=useQueryClient();
  const [selected,setSelected]=useState(""),[tab,setTab]=useState<Tab>("Aujourd'hui");
  const orgs=useQuery({queryKey:["os-orgs",userId],queryFn:()=>rows<Org>("os_orgs")});
  const org=orgs.data?.find(x=>x.id===selected)??orgs.data?.[0];
  const owner=org?.owner_id===userId;
  const data=useQuery({queryKey:["os-data",userId,org?.id],enabled:!!org,queryFn:async()=>{
    if(!org) throw new Error("Aucun espace.");
    const id=org.id;
    const [tasks,sops,inbox,goals,projects,members]=await Promise.all([rows<Mission>("os_tasks",id),rows<Sop>("os_sops",id),rows<InboxItem>("os_inbox",id),owner?rows<Goal>("os_goals",id):Promise.resolve([]),owner?rows<Project>("os_projects",id):Promise.resolve([]),owner?rows<Member>("os_members",id):Promise.resolve([])]);
    return {tasks,sops,inbox,goals,projects,members};
  }});
  const reload=()=>qc.invalidateQueries({queryKey:["os-data",userId,org?.id]});
  async function save(table:string,values:Record<string,unknown>){if(!org)throw new Error("Aucun espace.");await insert(table,{org_id:org.id,...values});await reload();}
  async function change(m:Mission,to:MissionStatus,evidence:string,blocker:string){
    const {data:updated,error}=await db.from("os_tasks").update({status:to,evidence,blocker}).eq("org_id",m.org_id).eq("id",m.id).eq("status",m.status).select("id").maybeSingle();
    if(error)throw error;if(!updated)throw new Error("Mission modifiée ou accès refusé. Actualisez.");await reload();
  }
  const d=data.data;
  const focus=d?dailyFocus(d.tasks,localDate(),userId):[];
  const card=(m:Mission)=><MissionCard key={m.id+":"+m.status} m={m} owner={owner} sop={d?.sops.find(s=>s.id===m.sop_id)} onChange={change}/>;
  const tabs:Tab[]=owner?["Aujourd'hui","Objectifs","Procédures","Équipe","Boîte de réception"]:["Aujourd'hui","Procédures","Boîte de réception"];
  return <div className="min-h-screen bg-background text-foreground"><header className="border-b"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-xs tracking-widest text-muted-foreground">BIIZ / OS</p><h1 className="text-xl font-semibold">Tour de contrôle</h1></div>{orgs.data?.length? <select aria-label="Organisation" className={input+" max-w-64"} value={org?.id??""} onChange={e=>{setSelected(e.target.value);setTab("Aujourd'hui");}}>{orgs.data.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select>:null}</div></header>
  <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-7">
  {orgs.isLoading?<p>Chargement…</p>:orgs.isError?<p role="alert">Impossible de charger les espaces OS. Vérifiez la connexion et la migration.</p>:<>
  {!org?<CaptureForm title="Créer mon organisation" onSave={async f=>{await insert("os_orgs",{name:text(f,"name")});await qc.invalidateQueries({queryKey:["os-orgs",userId]});}}><Field label="Nom de l’organisation"><input className={input} name="name" required maxLength={120}/></Field></CaptureForm>:<>
  <nav aria-label="Navigation OS" className="flex flex-wrap gap-2">{tabs.map(t=><button key={t} type="button" className={tab===t?button:outline} onClick={()=>setTab(t)}>{t}</button>)}</nav>
  {data.isLoading?<p>Chargement de l’espace…</p>:data.isError?<p role="alert">Les données n’ont pas pu être chargées. Aucun résultat n’est simulé.</p>:d&&<>
  {tab==="Aujourd'hui"&&<><section className={panel}><p className="text-xs text-muted-foreground">{localDate()} · {owner?"Direction":"Exécution"}</p><h2 className="mt-2 text-2xl font-semibold">Tes résultats prioritaires.</h2><p className="mt-2 text-sm text-muted-foreground">{focus.length} priorité(s) · {d.tasks.filter(m=>m.status==="blocked").length} blocage(s) · {d.tasks.filter(m=>m.status==="submitted").length} à valider</p></section>
  {focus.length?focus.map(card):<p className="text-sm text-muted-foreground">Aucune mission exécutable assignée.</p>}
  <h2 className="font-semibold">{owner?"Toutes les autres missions":"Mes autres missions"}</h2>{d.tasks.filter(m=>!focus.some(x=>x.id===m.id)).map(card)}
  {owner&&<CaptureForm title="Créer une mission" onSave={f=>save("os_tasks",{title:text(f,"title"),pole:text(f,"pole"),expected:text(f,"expected"),assignee_id:text(f,"assignee"),priority:text(f,"priority"),due_on:optional(f,"due"),project_id:optional(f,"project"),sop_id:optional(f,"sop")})}><Field label="Mission"><input className={input} name="title" required maxLength={200}/></Field><Field label="Résultat attendu"><textarea className={input} name="expected" required maxLength={2000}/></Field><Field label="Pôle"><Pole/></Field><Field label="Responsable"><select className={input} name="assignee"><option value={userId}>Moi</option>{d.members.filter(m=>m.user_id!==userId).map(m=><option value={m.user_id} key={m.user_id}>{m.pole} · {m.user_id.slice(0,8)}</option>)}</select></Field><Field label="Priorité"><select className={input} name="priority" defaultValue="P1"><option>P0</option><option>P1</option><option>P2</option></select></Field><Field label="Échéance"><input className={input} type="date" name="due"/></Field><Field label="Projet"><select className={input} name="project"><option value="">Aucun</option>{d.projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></Field><Field label="Procédure"><select className={input} name="sop"><option value="">Aucune</option>{d.sops.map(s=><option key={s.id} value={s.id}>{s.title} · v{s.version}</option>)}</select></Field></CaptureForm>}</>}
  {tab==="Objectifs"&&owner&&<><h2 className="text-xl font-semibold">Objectifs et projets</h2>{d.goals.map(g=><article className={panel} key={g.id}><h3 className="font-semibold">{g.title}</h3><p className="text-sm">{g.metric} · {g.due_on??"Sans échéance"}</p>{d.projects.filter(p=>p.goal_id===g.id).map(p=><p key={p.id} className="mt-2 border-t pt-2 text-sm">{p.title} — {p.outcome}</p>)}</article>)}{d.projects.filter(p=>!p.goal_id).map(p=><article className={panel} key={p.id}><h3>{p.title}</h3><p className="text-sm">{p.outcome}</p></article>)}
  <CaptureForm title="Nouvel objectif" onSave={f=>save("os_goals",{title:text(f,"title"),metric:text(f,"metric"),due_on:optional(f,"due")})}><Field label="Objectif"><input className={input} name="title" required maxLength={200}/></Field><Field label="Résultat mesurable"><input className={input} name="metric" required maxLength={300}/></Field><Field label="Échéance"><input className={input} type="date" name="due"/></Field></CaptureForm>
  <CaptureForm title="Nouveau projet" onSave={f=>save("os_projects",{title:text(f,"title"),outcome:text(f,"outcome"),goal_id:optional(f,"goal"),due_on:optional(f,"due")})}><Field label="Projet"><input className={input} name="title" required maxLength={200}/></Field><Field label="Livrable / critère de clôture"><textarea className={input} name="outcome" required maxLength={1000}/></Field><Field label="Objectif lié"><select className={input} name="goal"><option value="">Aucun</option>{d.goals.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></Field><Field label="Échéance"><input className={input} type="date" name="due"/></Field></CaptureForm></>}
  {tab==="Procédures"&&<><h2 className="text-xl font-semibold">Procédures accessibles</h2>{d.sops.map(s=><details key={s.id} className={panel}><summary className="cursor-pointer font-medium">{s.title} · v{s.version} · {s.pole}</summary><p className="mt-3 whitespace-pre-wrap text-sm">{s.steps}</p></details>)}{!d.sops.length&&<p>Aucune procédure publiée.</p>}{owner&&<CaptureForm title="Publier une procédure" onSave={f=>save("os_sops",{title:text(f,"title"),pole:text(f,"pole"),version:Number(text(f,"version")),steps:text(f,"steps")})}><Field label="Titre"><input className={input} name="title" required maxLength={200}/></Field><Field label="Pôle"><Pole/></Field><Field label="Version"><input className={input} name="version" type="number" min={1} step={1} defaultValue={1} required/></Field><Field label="Étapes, ressources et validation"><textarea className={input} name="steps" maxLength={20000} required rows={7}/></Field></CaptureForm>}</>}
  {tab==="Équipe"&&owner&&<><h2 className="text-xl font-semibold">Équipe et organisations</h2>{d.members.map(m=><div key={m.user_id} className={panel}><p>{m.pole}</p><p className="break-all text-xs text-muted-foreground">{m.user_id}</p></div>)}<CaptureForm title="Ajouter un compte BIIZ existant" onSave={f=>save("os_members",{user_id:text(f,"user"),pole:text(f,"pole")})}><Field label="Identifiant utilisateur (UUID)"><input className={input} name="user" required pattern="[0-9a-fA-F-]{36}"/></Field><Field label="Pôle"><Pole/></Field></CaptureForm><CaptureForm title="Créer un autre espace indépendant" onSave={async f=>{await insert("os_orgs",{name:text(f,"name")});await qc.invalidateQueries({queryKey:["os-orgs",userId]});}}><Field label="Nom"><input className={input} name="name" required maxLength={120}/></Field></CaptureForm></>}
  {tab==="Boîte de réception"&&<><CaptureForm title="Vide ta tête" onSave={f=>save("os_inbox",{body:text(f,"body")})}><Field label="Idée, demande, décision ou problème"><textarea className={input} name="body" required maxLength={10000}/></Field></CaptureForm>{d.inbox.map(i=><article key={i.id} className={panel}><p className="whitespace-pre-wrap">{i.body}</p><p className="text-xs text-muted-foreground">{new Date(i.created_at).toLocaleString("fr-FR")}</p></article>)}</>}
  </>}
  </>}
  </>}
  <footer className="border-t py-4 text-xs text-muted-foreground">BIIZ OS · Espace authentifié · Fondation en recette</footer>
  </main></div>;
}
