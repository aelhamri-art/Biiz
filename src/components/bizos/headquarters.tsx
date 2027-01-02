import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, AlertCircle, Briefcase, ChartNoAxesCombined, CircleCheck, FolderKanban, Wallet, Search } from "lucide-react";
import { projectProfile,projectInDomain,PROJECT_KIND_LABEL,PROJECT_STATE_LABEL,type Snapshot } from "@/lib/bizos";
import { ProjectDossier } from "./project-profile";
import { localDate } from "@/lib/os";
import { STAGE_LABEL } from "@/lib/loukas";
import type { Backend } from "./backend";
import { REPORT_KINDS } from "@/lib/agent-api";
import type { View } from "./command";

const panel = "rounded-2xl border border-white/10 bg-[#11141a] p-4 sm:p-5";
const action = "inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10";
const label = "text-xs font-medium text-slate-400";
const euro = (n:number) => new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:2}).format(n/100);
export function portfolioRows(s: Snapshot) {
  return s.projects.map(p=>{
    const tasks=s.tasks.filter(t=>t.project_id===p.id);
    return {project:p,total:tasks.length,done:tasks.filter(t=>t.status==="done").length,blocked:tasks.filter(t=>t.status==="blocked").length,review:tasks.filter(t=>t.status==="submitted").length};
  }).sort((a,b)=>b.blocked-a.blocked||b.review-a.review||a.project.title.localeCompare(b.project.title,"fr"));
}
export function ledgerTotals(receivables:{amount_cents:number}[],receipts:{amount_cents:number}[]) {
  const declared=receivables.reduce((a,r)=>a+Number(r.amount_cents),0);
  const collected=receipts.reduce((a,r)=>a+Number(r.amount_cents),0);
  return {declared,collected,outstanding:declared-collected};
}
function Metric({name,value,detail}:{name:string;value:string|number;detail?:string}) {
 return <div className={panel}><p className={label}>{name}</p><p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">{value}</p>{detail&&<p className="mt-1 text-[11px] text-slate-400">{detail}</p>}</div>;
}
function Section({title,children}:{title:string;children:React.ReactNode}) {
 return <section className="space-y-3"><h2 className="text-sm font-semibold tracking-wide text-slate-200">{title}</h2>{children}</section>;
}
export function Headquarters({s,backend,view,onView,onOpenMission,onGoal,onDecision,onProject,onMission,consoleHref}:{
 s:Snapshot;backend:Backend;view:"bridge"|"growth"|"studio";onView:(v:View)=>void;
 onOpenMission:(id:string)=>void;onGoal:(id:string)=>void;onDecision:()=>void;onProject:()=>void;onMission:()=>void;consoleHref?:string|undefined;
}) {
 const [search,setSearch]=useState("");
 const [project,setProject]=useState<string|null>(null);
 const [showArchived,setShowArchived]=useState(false);
 const [reportDay,setReportDay]=useState(()=>localDate());
 const reportsEnabled=s.owner&&backend.mode==="live"&&view==="bridge"&&!!backend.listDailyReports;
 const reports=useQuery({
   queryKey:["axium-daily-reports",backend.mode,backend.userId,s.org.id,reportDay],
   queryFn:()=>backend.listDailyReports!(s.org.id,reportDay),
   enabled:reportsEnabled,
   staleTime:30000,
 });
 const overview=useQuery({queryKey:["axium-overview",backend.mode,backend.userId,s.org.id],queryFn:()=>backend.managementOverview!(s.org.id),enabled:s.owner&&backend.mode==="live"&&!!backend.managementOverview&&view!=="studio"});
 const builds=useQuery({queryKey:["axium-studio",backend.mode,backend.userId,s.org.id],queryFn:()=>backend.listBuilds(s.org.id),enabled:s.owner&&view==="studio"});
 const today=localDate();
 const urgent=s.tasks.filter(t=>t.status!=="done"&&(t.status==="blocked"||t.status==="submitted"||t.priority==="P0"||(t.due_on&&t.due_on<today))).sort((a,b)=>Number(b.status==="blocked")-Number(a.status==="blocked")||Number(b.status==="submitted")-Number(a.status==="submitted")||a.priority.localeCompare(b.priority)||String(a.due_on??"9999").localeCompare(String(b.due_on??"9999")));
 const money=overview.data?ledgerTotals(overview.data.receivables,overview.data.receipts):null;
 const rows=portfolioRows(s).filter(r=>projectInDomain(r.project,view)&&(showArchived||projectProfile(r.project).project_state!=="archived")&&(r.project.title+" "+projectProfile(r.project).client_label).toLowerCase().includes(search.toLowerCase()));
 const selected=rows.find(r=>r.project.id===project);
 const live=backend.mode==="live";
 const heading=view==="bridge"?"Direction générale":view==="growth"?"AXIUM Growth":"AXIUM Studio";
 return <div className="space-y-6 text-slate-100">
  <header className="flex flex-wrap items-end justify-between gap-3">
    <div><p className="text-xs font-medium uppercase tracking-[.18em] text-slate-400">AXIUM GROUP / {s.org.name}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1><p className="mt-1 text-sm text-slate-400">{live?"Données de l’espace sélectionné.":"Simulation — aucune donnée de production."}</p></div>
    {s.owner&&<div className="flex flex-wrap gap-2"><button type="button" className={action} onClick={onDecision}>Décision +</button><button type="button" className={action} onClick={onProject}>Projet +</button><button type="button" className={action} onClick={onMission}>Mission +</button></div>}
  </header>
  {view==="bridge"&&<>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric name="Projets enregistrés" value={s.projects.length}/><Metric name="Blocages" value={s.tasks.filter(t=>t.status==="blocked").length}/>
      <Metric name="Preuves à valider" value={s.tasks.filter(t=>t.status==="submitted").length}/><Metric name="Encaissements déclarés" value={money?euro(money.collected):"—"} detail="Registre manuel, non bancaire"/>
    </div>
    {s.owner&&<Section title="Finance & engagements"><div className={panel+" grid gap-3 sm:grid-cols-3"}>
      <div><p className={label}>Créances enregistrées</p><p className="mt-1 text-xl tabular-nums">{money?euro(money.declared):"—"}</p></div>
      <div><p className={label}>Reste à encaisser</p><p className="mt-1 text-xl tabular-nums">{money?euro(money.outstanding):"—"}</p></div>
      <div>{consoleHref&&<a href={consoleHref} className={action}><Wallet size={15}/> Gestion financière <ArrowUpRight size={13}/></a>}<p className="mt-2 text-xs text-slate-400">{overview.isError?"Lecture du registre impossible.":money?"Montants saisis dans le registre existant.":"Données non chargées."}</p></div>
    </div></Section>}
    {s.owner&&<Section title="Rapports quotidiens">
      <div className={panel+" space-y-3"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm">Date (Paris)<input aria-label="Date des rapports" type="date" value={reportDay} max={today} onChange={e=>{if(e.target.value)setReportDay(e.target.value);}} className="rounded border border-white/15 bg-transparent p-1 text-slate-100"/></label>
          {reportsEnabled&&<button type="button" className={action} onClick={()=>void reports.refetch()} disabled={reports.isFetching}>Actualiser les rapports</button>}
        </div>
        {!reportsEnabled?<p className={label}>Source de rapports non disponible dans ce mode.</p>:reports.isError?<p role="alert" className="text-sm text-red-300">Lecture des rapports impossible. Réessaie sans interpréter cette erreur comme une absence de données.</p>:reports.isPending?<p className={label}>Lecture des rapports enregistrés…</p>:
          REPORT_KINDS.map(kind=>{
            const report=reports.data?.find(r=>r.kind===kind);
            const slot=kind==="sync_morning"?"06 h — Synchronisation":kind==="dg_daily"?"07 h — Briefing DG":"20 h — Clôture";
            return <div key={kind} className="border-t border-white/10 pt-3">
              <p className="text-xs font-semibold text-slate-300">{slot}</p>
              {report?<details className="mt-1"><summary className="cursor-pointer text-sm font-medium">{report.title}</summary><p className="mt-1 text-xs text-slate-400">Source : registre HQ · Actualisé le {new Date(report.updated_at).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-200">{report.body}</p></details>:<p className="mt-1 text-sm text-slate-400">Aucun rapport enregistré pour ce créneau.</p>}
            </div>;
          })}
        <p className={label}>Un rapport enregistré ne constitue pas à lui seul une preuve d'exécution ou de synchronisation.</p>
      </div>
    </Section>}
    <Section title="Arbitrages et risques">
      <div className={panel+" divide-y divide-white/10 !py-1"}>{urgent.slice(0,8).map(t=><button type="button" key={t.id} onClick={()=>onOpenMission(t.id)} className="flex w-full items-center gap-3 py-3 text-left"><AlertCircle size={16} className={t.status==="blocked"?"text-red-400":"text-amber-300"}/><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{t.title}</span><span className="block text-xs text-slate-400">{t.status==="blocked"?t.blocker:t.status==="submitted"?"Preuve soumise":t.priority+" · "+t.pole}</span></span><ArrowUpRight size={15}/></button>)}{!urgent.length&&<p className="py-4 text-sm text-slate-400">Aucune mission prioritaire ou bloquée recensée.</p>}<button type="button" className="py-3 text-xs text-slate-300" onClick={()=>onView("flow")}>Consulter toutes les missions →</button></div>
    </Section>
    <Section title={view==="bridge"?"Portefeuille de dossiers":view==="growth"?"Dossiers Growth":"Dossiers Studio"}>
      <div className={panel+" space-y-3"}>
        <div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 py-2"><Search size={16}/><input aria-label="Rechercher un projet" className="w-full bg-transparent text-sm outline-none" placeholder="Projet ou client…" value={search} onChange={e=>{setSearch(e.target.value);setProject(null);}}/></label><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Archives</label></div>
        {view!=="bridge"&&<p className={label}>Seuls les projets explicitement qualifiés pour ce pôle sont affichés. Qualifier les autres depuis HQ.</p>}
        <div className="divide-y divide-white/10">{rows.map(r=>{const p=projectProfile(r.project);return <button key={r.project.id} type="button" aria-pressed={project===r.project.id} onClick={()=>setProject(project===r.project.id?null:r.project.id)} className="flex w-full items-center justify-between gap-3 py-3 text-left"><span className="min-w-0"><span className="block text-sm font-medium">{r.project.title}</span><span className="block text-xs text-slate-400">{p.client_label||"Client à renseigner"} · {PROJECT_KIND_LABEL[p.project_kind]}</span></span><span className="shrink-0 text-right text-xs"><span className="block">{PROJECT_STATE_LABEL[p.project_state]}</span>{r.blocked>0&&<span className="text-red-300">{r.blocked} mission(s) bloquée(s)</span>}</span></button>;})}</div>
        {!rows.length&&<p className="text-sm text-slate-400">Aucun dossier correspondant.</p>}
        {selected&&<><ProjectDossier key={selected.project.id} project={selected.project} backend={backend} owner={s.owner}/><details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-sm">Missions liées · {selected.done}/{selected.total} validées</summary><div className="mt-3 space-y-2">{s.tasks.filter(t=>t.project_id===selected.project.id).map(t=><button key={t.id} type="button" className="block w-full text-left text-xs hover:underline" onClick={()=>onOpenMission(t.id)}>{t.title} · {t.status}</button>)}</div></details></>}
      </div>
    </Section>
    {s.owner&&<Section title="Objectifs et décisions"><div className={panel+" grid gap-4 md:grid-cols-2"}><div className="space-y-2">{s.goals.map(g=><button type="button" key={g.id} className="block text-left text-sm hover:underline" onClick={()=>onGoal(g.id)}>{g.title}<span className="block text-xs text-slate-400">{g.metric}</span></button>)}{!s.goals.length&&<p className={label}>Aucun objectif enregistré.</p>}</div><div className="space-y-2">{s.decisions.slice(0,5).map(d=><div key={d.id}><p className="text-sm font-medium">{d.title}</p><p className="text-xs text-slate-400">{d.rationale}</p></div>)}{!s.decisions.length&&<p className={label}>Aucune décision enregistrée.</p>}</div></div></Section>}
  </>}
  {view==="growth"&&<>
    <Section title={view==="bridge"?"Portefeuille de dossiers":view==="growth"?"Dossiers Growth":"Dossiers Studio"}>
      <div className={panel+" space-y-3"}>
        <div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 py-2"><Search size={16}/><input aria-label="Rechercher un projet" className="w-full bg-transparent text-sm outline-none" placeholder="Projet ou client…" value={search} onChange={e=>{setSearch(e.target.value);setProject(null);}}/></label><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Archives</label></div>
        {view!=="bridge"&&<p className={label}>Seuls les projets explicitement qualifiés pour ce pôle sont affichés. Qualifier les autres depuis HQ.</p>}
        <div className="divide-y divide-white/10">{rows.map(r=>{const p=projectProfile(r.project);return <button key={r.project.id} type="button" aria-pressed={project===r.project.id} onClick={()=>setProject(project===r.project.id?null:r.project.id)} className="flex w-full items-center justify-between gap-3 py-3 text-left"><span className="min-w-0"><span className="block text-sm font-medium">{r.project.title}</span><span className="block text-xs text-slate-400">{p.client_label||"Client à renseigner"} · {PROJECT_KIND_LABEL[p.project_kind]}</span></span><span className="shrink-0 text-right text-xs"><span className="block">{PROJECT_STATE_LABEL[p.project_state]}</span>{r.blocked>0&&<span className="text-red-300">{r.blocked} mission(s) bloquée(s)</span>}</span></button>;})}</div>
        {!rows.length&&<p className="text-sm text-slate-400">Aucun dossier correspondant.</p>}
        {selected&&<><ProjectDossier key={selected.project.id} project={selected.project} backend={backend} owner={s.owner}/><details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-sm">Missions liées · {selected.done}/{selected.total} validées</summary><div className="mt-3 space-y-2">{s.tasks.filter(t=>t.project_id===selected.project.id).map(t=><button key={t.id} type="button" className="block w-full text-left text-xs hover:underline" onClick={()=>onOpenMission(t.id)}>{t.title} · {t.status}</button>)}</div></details></>}
      </div>
    </Section>
    <div className="grid gap-3 sm:grid-cols-2"><div className={panel}><ChartNoAxesCombined size={22}/><h2 className="mt-2 font-semibold">Acquisition & contenu</h2><p className="mt-1 text-xs text-slate-400">Campagnes, créations, calendrier, diffusion et attribution existants.</p>{live&&<div className="mt-3 flex flex-wrap gap-2"><a className={action} href="/app?v=planifier&s=campagnes">Campagnes</a><a className={action} href="/app?v=diffuser&s=ads">SEA / Meta Ads</a><a className={action} href="/app?v=produire&s=contenus">SMMA / contenus</a><a className={action} href="/app?v=planifier&s=calendrier">Calendrier</a><a className={action} href="/app?v=mesurer&s=performance">Performance</a></div>}</div><div className={panel}><Briefcase size={22}/><h2 className="mt-2 font-semibold">Ventes & attribution</h2><p className="mt-1 text-xs text-slate-400">Prospection, CRM et données. Les accès restent ceux de chaque espace.</p>{live&&<div className="mt-3 flex flex-wrap gap-2"><a className={action} href="/sales">CRM / pipeline</a><a className={action} href="/data">Données</a><a className={action} href="/app?v=mesurer&s=analyse">Attribution</a></div>}</div></div>
    <Section title="Espaces marketing accessibles"><div className={panel+" divide-y divide-white/10"}>{overview.data?.marketing.map(w=><a href={"/app?w="+encodeURIComponent(w.id)} className="flex items-center justify-between py-3 text-sm" key={w.id}>{w.name}<ArrowUpRight size={15}/></a>)}{!overview.data?.marketing.length&&<p className="text-sm text-slate-400">{overview.isError?"Lecture impossible.":overview.isPending&&s.owner?"Chargement ou source indisponible.":"Aucun espace visible dans cette lecture."}</p>}<p className="pt-3 text-xs text-slate-400">Espaces autorisés pour le compte, pas un rapprochement automatique avec les clients HQ.</p></div></Section>
    <Section title="SEO / recherche / veille"><div className={panel}><p className="text-sm">Les procédures métier sont accessibles dans Core. La synchronisation automatique des données SEO, SEA, Meta et de veille concurrentielle n'est pas démontrée dans cette application.</p><button className={action+" mt-3"} type="button" onClick={()=>onView("procedures")}>Référentiel Growth →</button></div></Section>
  </>}
  {view==="studio"&&<>
    <Section title={view==="bridge"?"Portefeuille de dossiers":view==="growth"?"Dossiers Growth":"Dossiers Studio"}>
      <div className={panel+" space-y-3"}>
        <div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 py-2"><Search size={16}/><input aria-label="Rechercher un projet" className="w-full bg-transparent text-sm outline-none" placeholder="Projet ou client…" value={search} onChange={e=>{setSearch(e.target.value);setProject(null);}}/></label><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Archives</label></div>
        {view!=="bridge"&&<p className={label}>Seuls les projets explicitement qualifiés pour ce pôle sont affichés. Qualifier les autres depuis HQ.</p>}
        <div className="divide-y divide-white/10">{rows.map(r=>{const p=projectProfile(r.project);return <button key={r.project.id} type="button" aria-pressed={project===r.project.id} onClick={()=>setProject(project===r.project.id?null:r.project.id)} className="flex w-full items-center justify-between gap-3 py-3 text-left"><span className="min-w-0"><span className="block text-sm font-medium">{r.project.title}</span><span className="block text-xs text-slate-400">{p.client_label||"Client à renseigner"} · {PROJECT_KIND_LABEL[p.project_kind]}</span></span><span className="shrink-0 text-right text-xs"><span className="block">{PROJECT_STATE_LABEL[p.project_state]}</span>{r.blocked>0&&<span className="text-red-300">{r.blocked} mission(s) bloquée(s)</span>}</span></button>;})}</div>
        {!rows.length&&<p className="text-sm text-slate-400">Aucun dossier correspondant.</p>}
        {selected&&<><ProjectDossier key={selected.project.id} project={selected.project} backend={backend} owner={s.owner}/><details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-sm">Missions liées · {selected.done}/{selected.total} validées</summary><div className="mt-3 space-y-2">{s.tasks.filter(t=>t.project_id===selected.project.id).map(t=><button key={t.id} type="button" className="block w-full text-left text-xs hover:underline" onClick={()=>onOpenMission(t.id)}>{t.title} · {t.status}</button>)}</div></details></>}
      </div>
    </Section>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Metric name="Projets logiciels suivis" value={builds.data?.length??"—"}/><Metric name="Construction" value={builds.data?.filter(b=>b.stage==="construction").length??"—"}/><Metric name="Recette" value={builds.data?.filter(b=>b.stage==="recette").length??"—"}/><Metric name="Déclarés en ligne" value={builds.data?.filter(b=>b.stage==="en_ligne").length??"—"}/></div>
    <Section title="Production logicielle"><div className={panel+" space-y-3"}>{builds.data?.map(b=><div key={b.id} className="flex items-center gap-3 border-b border-white/10 pb-3"><FolderKanban size={20}/><div className="flex-1"><p className="text-sm font-medium">{b.title}</p><p className="text-xs text-slate-400">{b.client||"Client non renseigné"} · {STAGE_LABEL[b.stage]}</p></div></div>)}{!builds.data?.length&&<p className="text-sm text-slate-400">{builds.isError?"Source Studio indisponible.":builds.isPending?"Chargement ou accès indisponible.":"Aucun projet logiciel enregistré."}</p>}{s.owner&&<button type="button" onClick={()=>onView("loukas")} className={action}>Ouvrir les dossiers Studio <ArrowUpRight size={14}/></button>}</div></Section>
    <Section title="Méthode de production"><div className={panel}><p className="text-sm text-slate-300">Product → Design → Development → Quality → Deployment → Maintenance</p><p className="mt-2 text-xs text-slate-400">Les étapes de procédure et preuves sont conservées dans le référentiel ; la mise en ligne n'est pas une validation automatique de la qualité.</p><button type="button" className={action+" mt-3"} onClick={()=>onView("procedures")}><CircleCheck size={15}/> Playbooks et SOP Studio</button></div></Section>
  </>}
 </div>;
}
