import { useEffect, useMemo, useState } from "react";
import type { Snapshot, Sop } from "@/lib/bizos";
import type { Priority } from "@/lib/os";
import type { Backend } from "./backend";
import { Procedures } from "./views";
import { BookOpen, Search, Play, ExternalLink } from "lucide-react";

type Category = "SOP" | "Playbooks" | "Engines" | "Secteurs" | "Bibliothèques" | "Direction" | "Historique";
export function knowledgeCategory(s: Pick<Sop, "title" | "version">): Category {
  if (/^PB-\d{2} — /.test(s.title)) return "Playbooks";
  if (s.title.startsWith("ENGINE — ")) return "Engines";
  if (s.title.startsWith("SECTEUR — ")) return "Secteurs";
  if (s.title.startsWith("BIBLIOTHÈQUE — ")) return "Bibliothèques";
  if (s.title.startsWith("DIRECTION — ")) return "Direction";
  if (/^[A-Z]{2,4}-\d{3} — /.test(s.title) && s.version >= 3) return "SOP";
  return "Historique";
}
const categories: Category[] = ["SOP", "Playbooks", "Engines", "Secteurs", "Bibliothèques", "Direction", "Historique"];
export function playbookSteps(text: string) {
  return text.split(/\r?\n/).flatMap(line => {
    const m = /^(\d+)\. ([A-Z]{2,4}-\d{3}) — (.+) → preuve : (.+)$/.exec(line);
    return m ? [{ordinal: Number(m[1]), code: m[2]!, title: m[3]!, proof: m[4]!}] : [];
  });
}
const PAGE = 12;
const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const field = "w-full rounded-lg border border-[var(--bz-line)] bg-[#10141b] px-3 py-2 text-sm text-[var(--bz-ink)]";
const button = "bz-btn bz-btn-ghost !px-3 !py-2 !text-xs disabled:opacity-40";
export function KnowledgePanel({s,backend,onChanged}: {s: Snapshot; backend: Backend; onChanged: () => Promise<void>}) {
  const [category,setCategory] = useState<Category>("SOP");
  const [query,setQuery] = useState("");
  const [pole,setPole] = useState("");
  const [page,setPage] = useState(0);
  const [selectedId,setSelected] = useState<string|null>(null);
  const [mandate,setMandate] = useState("");
  const [project,setProject] = useState("");
  const [priority,setPriority] = useState<Priority>("P1");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [result,setResult] = useState("");
  const [availability,setAvailability] = useState<"checking"|"ready"|"missing"|"error">("checking");
  useEffect(()=>{
    let active=true;
    setAvailability("checking");
    if (backend.mode!=="live" || !s.owner || !backend.playbookAvailable) {
      setAvailability("missing");
      return;
    }
    void backend.playbookAvailable(s.org.id).then(
      ok=>{if(active)setAvailability(ok?"ready":"missing");},
      ()=>{if(active)setAvailability("error");},
    );
    return ()=>{active=false;};
  },[backend,s.owner,s.org.id]);
  const counts = useMemo(() => Object.fromEntries(categories.map(c=>[c,s.sops.filter(x=>knowledgeCategory(x)===c).length])),[s.sops]);
  const filtered = useMemo(() => s.sops.filter(x=>knowledgeCategory(x)===category && (!pole||x.pole===pole) && (!query||norm(x.title+" "+x.steps).includes(norm(query)))).sort((a,b)=>a.title.localeCompare(b.title,"fr")),[s.sops,category,pole,query]);
  const pageCount = Math.max(1,Math.ceil(filtered.length/PAGE));
  const currentPage = Math.min(page,pageCount-1);
  const visible = filtered.slice(currentPage*PAGE,(currentPage+1)*PAGE);
  const selected = filtered.find(x=>x.id===selectedId);
  const selectedSteps = selected && category==="Playbooks" ? playbookSteps(selected.steps) : [];
  const missing = selectedSteps.filter(st=>s.sops.filter(x=>x.version===3&&x.title.split(" — ")[0]===st.code).length!==1);
  const ordered = selectedSteps.every((st,i)=>st.ordinal===i+1);
  const canLaunch = availability==="ready" && backend.mode==="live" && s.owner && !!backend.launchPlaybook && selected?.version===2 && selectedSteps.length>0 && ordered && !missing.length && /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(mandate);
  const reset = () => {setPage(0);setSelected(null);setResult("");setError("");};
  async function launch() {
    if (!selected || !canLaunch || !backend.launchPlaybook || busy) return;
    setBusy(true);setError("");setResult("");
    try {
      const r = await backend.launchPlaybook(s.org.id,selected.id,mandate,project||null,priority);
      setResult((r.created?"Créées : ":"Déjà présentes : ")+r.missions+" missions. Exécution externe non déclenchée. Référence "+r.run_id);
      await onChanged();
    } catch(e) {setError(e instanceof Error?e.message:"Lancement impossible ; aucune réussite déclarée.");}
    finally {setBusy(false);}
  }
  return <section aria-label="Référentiel opérationnel" className="space-y-4">
    <div className="bz-panel p-5">
      <div className="flex items-center gap-2"><BookOpen size={19}/><h2 className="text-xl font-semibold">Référentiel opérationnel</h2></div>
      <p className="mt-1 text-xs text-[var(--bz-mute)]">Données de l'espace sélectionné, versions et procédures réelles. Un brouillon importé n'est ni une procédure validée ni une synchronisation Drive en temps réel.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {categories.map(c=><button type="button" key={c} aria-pressed={category===c} className={button+(category===c?" bg-white/10":"")} onClick={()=>{setCategory(c);setPole("");reset();}}>{c} <span className="ml-1 text-[var(--bz-faint)]">{counts[c]??0}</span></button>)}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_180px]">
        <label className="flex items-center gap-2"><Search size={16}/><input aria-label="Rechercher dans le référentiel" value={query} onChange={e=>{setQuery(e.target.value);reset();}} className={field} placeholder="ID, métier, procédure, mot-clé…"/></label>
        <select aria-label="Filtrer par pôle" className={field} value={pole} onChange={e=>{setPole(e.target.value);reset();}}><option value="">Tous les pôles</option>{[...new Set(s.sops.filter(x=>knowledgeCategory(x)===category).map(x=>x.pole))].sort().map(p=><option key={p}>{p}</option>)}</select>
      </div>
    </div>
    {category==="SOP"||category==="Historique" ? <Procedures s={{...s,sops:visible}}/> :
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-2">{visible.map(x=><button key={x.id} type="button" aria-pressed={x.id===selectedId} className={"bz-panel block w-full p-4 text-left "+(x.id===selectedId?"ring-1 ring-[var(--bz-signal)]":"")} onClick={()=>{setSelected(x.id);setError("");setResult("");}}>
          <p className="bz-eyebrow">{x.pole} · v{x.version}</p><p className="mt-1 text-sm font-semibold">{x.title}</p>
        </button>)}{!visible.length&&<p className="bz-panel p-5 text-sm text-[var(--bz-mute)]">Aucun enregistrement correspondant dans cet espace.</p>}</div>
        {selected ? <article className="bz-panel min-w-0 space-y-4 p-5">
          <h3 className="text-lg font-semibold">{selected.title}</h3>
          {category==="Playbooks"&&<><p className="text-sm text-[var(--bz-mute)]">{selectedSteps.length} étapes identifiées · {missing.length} références manquantes ou ambiguës.</p>
            <ol className="space-y-2">{selectedSteps.map(st=><li key={st.ordinal} className="border-b border-[var(--bz-line)] pb-2 text-sm"><b>{st.ordinal}. {st.code} — {st.title}</b><p className="text-xs text-[var(--bz-mute)]">Preuve : {st.proof}</p></li>)}</ol>
            {s.owner&&backend.mode==="live"&&<form className="space-y-3 rounded-xl border border-[var(--bz-line)] p-3" onSubmit={e=>{e.preventDefault();void launch();}}>
              <h4 className="font-semibold">Préparer un mandat</h4>
              {availability!=="ready"&&<p role="status" className="rounded-lg border border-amber-500/30 p-2 text-xs text-amber-200">{availability==="checking"?"Vérification de la base…":availability==="missing"?"Orchestration non activée : la migration doit être appliquée par le pipeline de déploiement.": "Vérification impossible ; aucune mission ne sera créée."}</p>}
              <p className="text-xs text-[var(--bz-mute)]">Crée des missions persistantes dans l'ordre des dépendances, avec preuve attendue. Aucune campagne, publication ou dépense n'est lancée automatiquement. Les SOP RC3 restent à tester.</p>
              <label className="block text-xs">Référence du mandat<input className={field+" mt-1"} value={mandate} onChange={e=>setMandate(e.target.value)} required pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,39}" maxLength={40} placeholder="MANDAT-001"/></label>
              <label className="block text-xs">Projet<select className={field+" mt-1"} value={project} onChange={e=>setProject(e.target.value)}><option value="">Aucun projet associé</option>{s.projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
              <label className="block text-xs">Priorité<select className={field+" mt-1"} value={priority} onChange={e=>setPriority(e.target.value as Priority)}><option>P0</option><option>P1</option><option>P2</option></select></label>
              <button type="submit" className="bz-btn bz-btn-primary" disabled={!canLaunch||busy}><Play size={14}/>{busy?"Création…":"Créer les missions du Playbook"}</button>
              {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}{result&&<p role="status" className="text-sm">{result}</p>}
            </form>}</>}
          <details open={category!=="Playbooks"}><summary className="cursor-pointer text-sm font-semibold">Référentiel et source</summary><pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-[var(--bz-mute)]">{selected.steps}</pre></details>
          {selected.steps.match(/https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]+\/edit/)?.[0]&&<a className={button+" inline-flex items-center gap-1"} href={selected.steps.match(/https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]+\/edit/)![0]} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Source officielle</a>}
        </article>:<div className="bz-panel p-6 text-sm text-[var(--bz-mute)]">Sélectionne un référentiel pour l'ouvrir.</div>}
      </div>}
    <div className="flex items-center justify-between text-xs text-[var(--bz-mute)]"><span>{filtered.length} enregistrements · page {currentPage+1}/{pageCount}</span><div className="flex gap-2"><button type="button" className={button} disabled={currentPage===0} onClick={()=>{setPage(currentPage-1);setSelected(null);}}>Précédent</button><button type="button" className={button} disabled={currentPage+1>=pageCount} onClick={()=>{setPage(currentPage+1);setSelected(null);}}>Suivant</button></div></div>
  </section>;
}
