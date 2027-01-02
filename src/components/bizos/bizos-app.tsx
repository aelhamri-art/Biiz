import { useEffect, useState, type ReactNode } from "react";
import {
  Bot,
  BookOpen,
  Briefcase,
  Command as CommandIcon,
  Inbox,
  LayoutGrid,
  Plus,
  Radar,
  RefreshCw,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import type { Signal } from "@/lib/bizos";
import type { Backend } from "./backend";
import { useBizOs, PORTFOLIO } from "./use-bizos";
import { Headquarters } from "./headquarters";
import { Crew, Flow, GoalPanel, Portfolio } from "./views";
import { KnowledgePanel } from "./knowledge-panel";
import {
  DecisionForm,
  GoalForm,
  MissionForm,
  MissionPanel,
  ProjectForm,
  TriagePanel,
} from "./panels";
import { Palette, type PaletteAction, type View } from "./command";
import { ErrorLine, Label, Modal, errorText } from "./primitives";
import { LoukasStudio, type LoukasAi } from "./loukas";
import { AgentsPanel } from "./agents";

export type Advisor = (
  orgId: string,
  question: string,
) => Promise<{ advice: string; limited: boolean }>;
type Create =
  | { kind: "mission"; title?: string; project?: string }
  | { kind: "goal"; title?: string }
  | { kind: "decision"; title?: string }
  | { kind: "project"; goal?: string }
  | null;

export function BizOsApp({
  backend,
  banner,
  advisor,
  consoleHref,
  homeHref,
  loukas,
}: {
  backend: Backend;
  /** Loukas generations (live only); the demo opens the example build without AI. */
  loukas?: LoukasAi | undefined;
  banner?: ReactNode;
  advisor?: Advisor | undefined;
  consoleHref?: string | undefined;
  /** BIIZ home ("Aujourd'hui"); live only. */
  homeHref?: string | undefined;
}) {
  const os = useBizOs(backend);
  const s = os.snapshot.data;
  const [view, setView] = useState<View>("bridge");
  const [mission, setMission] = useState<string | null>(null);
  const [goal, setGoal] = useState<string | null>(null);
  const [triage, setTriage] = useState(false);
  const [palette, setPalette] = useState(false);
  const [create, setCreate] = useState<Create>(null);
  const [asking, setAsking] = useState(false);
  const [toast, setToast] = useState("");
  const owner = !!s?.owner;
  const orgs = os.orgs.data ?? [];
  const inPortfolio = os.selected === PORTFOLIO;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      const t = e.target as HTMLElement | null;
      if (
        (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (document.querySelector("[role=dialog]")) return;
      const views: Record<string, View> = {
        "1": "bridge",
        "2": "flow",
        "3": "crew",
        "4": "procedures",
        "5": "loukas",
        "6": "agents",
      };
      const next = views[e.key];
      if (next && ((next !== "crew" && next !== "loukas" && next !== "agents" && next !== "studio") || owner)) {
        if (inPortfolio && os.org) os.select(os.org.id);
        setView(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [owner, inPortfolio, os]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  async function onPalette(a: PaletteAction) {
    try {
      if (a.type === "capture") {
        await os.actions.capture(a.text);
        setToast("Capturé. Tu le transformeras plus tard.");
      } else if (a.type === "mission") setCreate({ kind: "mission", title: a.text });
      else if (a.type === "goal") setCreate({ kind: "goal", title: a.text });
      else if (a.type === "decision") setCreate({ kind: "decision", title: a.text });
      else if (a.type === "view") {
        if (a.view === "portfolio") os.select(PORTFOLIO);
        else if (inPortfolio && os.org) os.select(os.org.id);
        setView(a.view === "portfolio" ? "bridge" : a.view);
      } else if (a.type === "open") setMission(a.id);
      else if (a.type === "org") {
        os.select(a.id);
        setView("bridge");
      } else if (a.type === "triage") setTriage(true);
      else if (a.type === "advisor") setAsking(true);
    } catch (e) {
      setToast("Non enregistré : " + errorText(e));
    }
  }
  function onSignal(sig: Signal) {
    if (sig.target.type === "mission") setMission(sig.target.id);
    else if (sig.target.type === "goal") setGoal(sig.target.id);
    else if (sig.target.type === "project") {
      setView("flow");
    } else setTriage(true);
  }

  const area = view==="growth" ? "growth" : view==="studio"||view==="loukas" ? "studio" : view==="procedures"||view==="agents"||view==="crew" ? "procedures" : "bridge";
  const dock: {id:View;label:string;icon:ReactNode;show:boolean}[] = [
    {id:"bridge",label:"HQ",icon:<Radar size={17}/>,show:true},
    {id:"growth",label:"Growth",icon:<Target size={17}/>,show:true},
    {id:"studio",label:"Studio",icon:<Briefcase size={17}/>,show:owner},
    {id:"procedures",label:"Core",icon:<BookOpen size={17}/>,show:true},
  ];
  const sectionLinks: {id:View;label:string;show:boolean}[] = area==="bridge" ? [
    {id:"bridge",label:"Direction",show:true},{id:"flow",label:"Missions",show:true}
  ] : area==="studio" ? [
    {id:"studio",label:"Production",show:true},{id:"loukas",label:"Dossiers logiciels",show:owner}
  ] : area==="procedures" ? [
    {id:"procedures",label:"Référentiel",show:true},{id:"crew",label:"Équipe",show:owner},{id:"agents",label:"Agents IA",show:owner}
  ] : [];
  const pending = s?.inbox.filter((i) => !i.processed).length ?? 0;

  return (
    <div className="bz-scope bizos">
      <header className="sticky top-0 z-40 isolate bg-[#0c0e12] px-3 pb-2 pt-3 sm:px-5">
        <div className="bz-dock mx-auto flex max-w-[1440px] items-center gap-2 rounded-[22px] px-3 py-2 sm:gap-3 sm:px-4">
          {homeHref && (
            <a
              href={homeHref}
              className="shrink-0 rounded-full px-2.5 py-1.5 text-[13px] text-[var(--bz-mute)] transition hover:bg-white/5 hover:text-white"
              aria-label="Retour à Aujourd'hui"
            >
              ← <span className="hidden sm:inline">Aujourd'hui</span>
            </a>
          )}
          <a
            href={backend.mode === "live" ? "/os" : "/os/demo"}
            className="flex shrink-0 items-center gap-2.5 pr-1"
            aria-label="AXIUM HQ"
          >
            <Mark />
            <span className="text-[13px] font-semibold tracking-tight sm:text-[15px]">
              AXIUM<span className="text-[var(--bz-signal)]"> HQ</span>
            </span>
          </a>
          {orgs.length > 0 && (
            <select
              aria-label="Activité"
              value={os.selected}
              onChange={(e) => {
                os.select(e.target.value);
                setView("bridge");
              }}
              className="max-w-[10rem] truncate rounded-full border border-[var(--bz-line)] bg-transparent px-3 py-1.5 text-sm text-[var(--bz-ink)] sm:max-w-[14rem]"
            >
              {os.multi && (
                <option value={PORTFOLIO} className="bg-[#0c0e12]">
                  ◎ Toutes les activités
                </option>
              )}
              {orgs.map((o) => (
                <option key={o.id} value={o.id} className="bg-[#0c0e12]">
                  {o.name}
                </option>
              ))}
            </select>
          )}
          <nav
            aria-label="Vues"
            className="mx-auto hidden items-center gap-0.5 rounded-full bg-white/[.03] p-1 md:flex"
          >
            {!inPortfolio &&
              s &&
              dock
                .filter((d) => d.show)
                .map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-current={area === d.id ? "page" : undefined}
                    onClick={() => setView(d.id)}
                    className={
                      "flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm transition " +
                      (area === d.id
                        ? "bg-white text-black"
                        : "text-[var(--bz-mute)] hover:text-white")
                    }
                  >
                    {d.icon}
                    {d.label}
                  </button>
                ))}
            {inPortfolio && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 text-sm text-[var(--bz-mute)]">
                <LayoutGrid size={16} />
                Portefeuille
              </span>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 md:ml-0">
            {s && pending > 0 && (
              <button
                type="button"
                onClick={() => setTriage(true)}
                className="relative rounded-full p-2 text-[var(--bz-mute)] hover:bg-white/5 hover:text-white"
                aria-label={`${pending} captures à trier`}
              >
                <Inbox size={18} />
                <span className="bz-num absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-[var(--bz-sky)] text-[9px] font-bold text-black">
                  {pending}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPalette(true)}
              className="flex items-center gap-2 rounded-full border border-[var(--bz-line-hi)] py-1.5 pl-3 pr-2 text-sm text-[var(--bz-mute)] transition hover:text-white"
              aria-label="Ouvrir la commande (⌘K)"
            >
              <Plus size={15} className="text-[var(--bz-signal)]" />
              <span className="hidden sm:inline">Capturer, créer, chercher</span>
              <kbd className="bz-num hidden items-center gap-0.5 rounded-md border border-[var(--bz-line)] px-1.5 py-0.5 text-[10px] lg:flex">
                <CommandIcon size={10} />K
              </kbd>
            </button>
          </div>
        </div>
        {s && !inPortfolio && (
          <nav
            aria-label="Vues (mobile)"
            className="bz-dock mx-auto mt-2 grid max-w-[1440px] grid-cols-4 rounded-[14px] p-1 md:hidden"
          >
            {dock
              .filter((d) => d.show)
              .map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-current={area === d.id ? "page" : undefined}
                  onClick={() => setView(d.id)}
                  className={
                    "flex flex-1 flex-col items-center gap-0.5 rounded-[10px] py-2 text-[12px] " +
                    (area === d.id ? "bg-white/10 text-white" : "text-[var(--bz-mute)]")
                  }
                >
                  {d.icon}
                  {d.label}
                </button>
              ))}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-[1440px] px-3 pb-16 pt-5 sm:px-5">
        {banner}
        {s && !inPortfolio && sectionLinks.length>0 && (
          <nav aria-label="Opérations du pôle" className="mb-5 flex flex-wrap gap-2">
            {sectionLinks.filter(d=>d.show).map(d=><button type="button" key={d.id} aria-current={view===d.id?"page":undefined} onClick={()=>setView(d.id)} className={"rounded-lg border border-white/10 px-3 py-2 text-xs "+(view===d.id?"bg-white/10 text-white":"text-slate-400")}>{d.label}</button>)}
            {s.owner&&consoleHref&&area==="bridge"&&<a href={consoleHref} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400">Finances & administration</a>}
          </nav>
        )}
        {os.orgs.isLoading ? (
          <Loading />
        ) : os.orgs.isError ? (
          <Failure message={errorText(os.orgs.error)} onRetry={() => void os.orgs.refetch()} />
        ) : !orgs.length ? (
          <FirstOrg onCreate={os.actions.createOrg} consoleHref={consoleHref} />
        ) : inPortfolio ? (
          os.portfolio.isLoading ? (
            <Loading />
          ) : os.portfolio.isError ? (
            <Failure
              message={errorText(os.portfolio.error)}
              onRetry={() => void os.portfolio.refetch()}
            />
          ) : (
            <Portfolio
              orgs={orgs}
              tasks={os.portfolio.data ?? []}
              userId={backend.userId}
              onEnter={(id) => {
                os.select(id);
                setView("bridge");
              }}
            />
          )
        ) : os.snapshot.isLoading || !s ? (
          os.snapshot.isError ? (
            <Failure
              message={errorText(os.snapshot.error)}
              onRetry={() => void os.snapshot.refetch()}
            />
          ) : (
            <Loading />
          )
        ) : (
          <div key={s.org.id + view}>
            {(view==="bridge"||view==="growth"||view==="studio") && <Headquarters s={s} backend={backend} view={view} onView={setView} onOpenMission={setMission} onGoal={setGoal} onDecision={()=>setCreate({kind:"decision"})} onProject={()=>setCreate({kind:"project"})} onMission={()=>setCreate({kind:"mission"})} consoleHref={consoleHref}/>}
            {view === "flow" && <Flow s={s} onOpen={setMission} />}
            {view === "crew" && owner && <Crew s={s} onOpen={setMission} />}
            {view === "procedures" && <KnowledgePanel s={s} backend={backend} onChanged={os.refresh} />}
            {view === "agents" && owner && <AgentsPanel s={s} backend={backend} />}
            {view === "loukas" && owner && (
              <LoukasStudio
                s={s}
                backend={backend}
                ai={loukas}
                onOpenMission={setMission}
                onChanged={os.refresh}
              />
            )}
          </div>
        )}
        {os.snapshot.isFetching && s && (
          <span className="fixed bottom-4 left-4 z-30 flex items-center gap-2 rounded-full border border-[var(--bz-line)] bg-black/60 px-3 py-1.5 text-[11px] text-[var(--bz-mute)] backdrop-blur">
            <RefreshCw size={11} className="animate-spin" />
            Synchronisation
          </span>
        )}
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--bz-line)] pt-5 text-xs text-[var(--bz-faint)]">
          <span>AXIUM HQ · Studio / Growth / Core</span>
          {consoleHref && (
            <a href={consoleHref} className="hover:text-[var(--bz-mute)]">
              Console complète : équipe, finances, rituels, import, export →
            </a>
          )}
        </footer>
      </main>

      {s && (
        <>
          <MissionPanel
            s={s}
            mission={s.tasks.find((t) => t.id === mission)}
            onClose={() => setMission(null)}
            onTransition={async (...a) => {
              await os.actions.transition(...a);
              if (a[1] === "done") setToast("Victoire enregistrée.");
            }}
          />
          <TriagePanel s={s} open={triage} onOpenChange={setTriage} onTriage={os.actions.triage} />
          <GoalPanel
            s={s}
            goalId={goal}
            onClose={() => setGoal(null)}
            onOpenMission={(id) => {
              setGoal(null);
              setMission(id);
            }}
            onAddProject={(g) => {
              setGoal(null);
              setCreate({ kind: "project", goal: g });
            }}
            onAddMission={(p) => {
              setGoal(null);
              setCreate({ kind: "mission", project: p });
            }}
          />
          <Modal
            open={create?.kind === "mission"}
            onOpenChange={(o) => {
              if (!o) setCreate(null);
            }}
            title="Nouvelle mission"
          >
            {create?.kind === "mission" && (
              <MissionForm
                s={s}
                initialTitle={create.title}
                defaultProject={create.project}
                onSubmit={async (input) => {
                  await os.actions.createMission(input);
                  setCreate(null);
                  setToast("Mission créée.");
                }}
              />
            )}
          </Modal>
          <Modal
            open={create?.kind === "goal"}
            onOpenChange={(o) => {
              if (!o) setCreate(null);
            }}
            title="Nouvel objectif"
          >
            {create?.kind === "goal" && (
              <GoalForm
                initialTitle={create.title}
                onSubmit={async (t, m, d) => {
                  await os.actions.createGoal(t, m, d);
                  setCreate(null);
                  setToast("Objectif fixé.");
                }}
              />
            )}
          </Modal>
          <Modal
            open={create?.kind === "project"}
            onOpenChange={(o) => {
              if (!o) setCreate(null);
            }}
            title="Nouveau projet"
          >
            {create?.kind === "project" && (
              <ProjectForm
                s={s}
                goalId={create.goal}
                onSubmit={async (t, o, g, d, profile) => {
                  await os.actions.createProject(t, o, g, d, profile);
                  setCreate(null);
                  setToast("Projet créé.");
                }}
              />
            )}
          </Modal>
          <Modal
            open={create?.kind === "decision"}
            onOpenChange={(o) => {
              if (!o) setCreate(null);
            }}
            title="Acter une décision"
          >
            {create?.kind === "decision" && (
              <DecisionForm
                initialTitle={create.title}
                onSubmit={async (t, r) => {
                  await os.actions.recordDecision(t, r);
                  setCreate(null);
                  setToast("Décision actée.");
                }}
              />
            )}
          </Modal>
          {advisor && (
            <Modal open={asking} onOpenChange={setAsking} title="Maximus · avis de direction">
              <AdvisorForm
                orgId={s.org.id}
                advisor={advisor}
                onKeep={async (body) => {
                  await os.actions.capture(body);
                  setAsking(false);
                  setToast("Proposition gardée dans les captures.");
                }}
              />
            </Modal>
          )}
        </>
      )}
      <Palette
        open={palette}
        onOpenChange={setPalette}
        s={inPortfolio ? undefined : s}
        orgs={orgs}
        owner={owner}
        canAsk={!!advisor}
        onAction={onPalette}
      />
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-[var(--bz-line-hi)] bg-[#111419] px-4 py-2 text-sm shadow-2xl animate-in fade-in-0 slide-in-from-bottom-2"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

/**
 * AXIUM's existing capabilities are exposed as four business domains.
 * This is navigation over the same authenticated views and backend, not a second OS.
 * Workspace selection and server-side authorization remain unchanged.
 */
export function AgencyNavigation({
  live, owner, ready, multiple, inPortfolio, view, organisation, consoleHref,
  onView, onPortfolio, onDecision, onMission, onProject,
}: {
  live: boolean;
  owner: boolean;
  ready: boolean;
  multiple: boolean;
  inPortfolio: boolean;
  view: View;
  organisation?: string | undefined;
  consoleHref?: string | undefined;
  onView: (view: View) => void;
  onPortfolio: () => void;
  onDecision: () => void;
  onMission: () => void;
  onProject: () => void;
}) {
  const actionClass = "rounded-lg border border-[var(--bz-line)] px-2.5 py-1.5 text-xs text-[var(--bz-ink)] transition hover:border-[var(--bz-line-hi)] hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40";
  const active = view === "bridge" || view === "flow" ? "HQ" : view === "loukas" ? "Studio" : "Core";
  const workspaces = [
    { name: "HQ", title: "Direction générale", icon: <Radar size={17} />, subtitle: "Objectifs, clients, missions, décisions et pilotage" },
    { name: "Growth", title: "Acquisition & croissance", icon: <Target size={17} />, subtitle: "Campagnes, contenus, prospection, attribution et données" },
    { name: "Studio", title: "Production logicielle", icon: <Briefcase size={17} />, subtitle: "Projets clients, construction, recette et livraison" },
    { name: "Core", title: "Infrastructure opérationnelle", icon: <BookOpen size={17} />, subtitle: "Procédures, équipe, agents, accès et administration" },
  ] as const;
  const jump = (label: string, target: View, allowed = ready) => (
    <button type="button" className={actionClass} disabled={!allowed} onClick={() => onView(target)}>
      {label}
    </button>
  );
  return (
    <section aria-label="AXIUM OS — espaces métier" className="mb-6 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="bz-eyebrow">AXIUM GROUP · 2027</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Agence opérationnelle</h1>
          <p className="mt-1 text-xs text-[var(--bz-mute)]">
            {inPortfolio ? "Vue portefeuille · sélectionne une activité pour agir." : organisation ? organisation : "Sélectionne ou crée une activité."}
            {!live && " · Démonstration : aucune donnée de production."}
          </p>
        </div>
        {ready && owner && (
          <div className="flex flex-wrap gap-2" aria-label="Commandes de direction">
            <button type="button" className={actionClass} onClick={onDecision}>Acter une décision</button>
            <button type="button" className={actionClass} onClick={onMission}>Créer une mission</button>
            <button type="button" className={actionClass} onClick={onProject}>Créer un projet</button>
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {workspaces.map((p) => (
          <article key={p.name} className={"bz-panel min-w-0 p-4 " + (active === p.name && ready ? "ring-1 ring-[var(--bz-line-hi)]" : "")}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--bz-signal)]">{p.icon}</span>
              <span className="bz-eyebrow">{p.name}</span>
            </div>
            <h2 className="mt-3 text-sm font-semibold">{p.title}</h2>
            <p className="mt-1 min-h-9 text-xs leading-relaxed text-[var(--bz-mute)]">{p.subtitle}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {p.name === "HQ" && <>
                {jump("Cockpit", "bridge")}
                {jump("Missions", "flow")}
                {multiple && <button type="button" className={actionClass} onClick={onPortfolio}>Portefeuille</button>}
                {live && <a className={actionClass} href="/aujourdhui">Aujourd'hui</a>}
              </>}
              {p.name === "Growth" && (live ? <>
                <a className={actionClass} href="/app">Marketing</a>
                <a className={actionClass} href="/app?v=diffuser&s=ads">Publicité</a>
                <a className={actionClass} href="/app?v=produire&s=contenus">Contenus</a>
                <a className={actionClass} href="/sales">CRM / ventes</a>
                <a className={actionClass} href="/data">Données</a>
              </> : <span className="text-xs text-[var(--bz-mute)]">Outils connectés dans l'espace authentifié.</span>)}
              {p.name === "Studio" && <>
                {jump("Construction", "loukas", ready && owner)}
                {jump("Projets / missions", "flow")}
                {ready && owner && <button type="button" className={actionClass} onClick={onProject}>Nouveau projet</button>}
              </>}
              {p.name === "Core" && <>
                {jump("SOP", "procedures")}
                {jump("Équipe", "crew", ready && owner)}
                {jump("Agents IA", "agents", ready && owner)}
                {live && owner && consoleHref && <a className={actionClass} href={consoleHref}>Administration</a>}
              </>}
            </div>
          </article>
        ))}
      </div>
      {live && <p className="text-[11px] text-[var(--bz-faint)]">Les espaces métier réutilisent les outils existants. Les espaces Marketing et Sales conservent leur sélection et leurs permissions propres ; aucune synchronisation nouvelle n'est supposée.</p>}
    </section>
  );
}

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
      <circle cx="13" cy="13" r="11.5" fill="none" stroke="rgba(255,255,255,.22)" />
      <circle cx="13" cy="13" r="7" fill="none" stroke="rgba(255,255,255,.45)" />
      <path
        d="M13 1.5 A11.5 11.5 0 0 1 24.5 13"
        fill="none"
        stroke="var(--bz-signal)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="13" cy="13" r="2.6" fill="var(--bz-signal)" />
    </svg>
  );
}

function Loading() {
  return (
    <div className="grid gap-4 lg:grid-cols-12" aria-busy="true" aria-label="Chargement">
      <div className="bz-panel h-64 animate-pulse lg:col-span-8" />
      <div className="bz-panel h-64 animate-pulse lg:col-span-4" />
      <div className="bz-panel h-48 animate-pulse lg:col-span-8" />
      <div className="bz-panel h-48 animate-pulse lg:col-span-4" />
    </div>
  );
}

function Failure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="bz-panel mx-auto max-w-lg p-8 text-center">
      <p className="font-semibold">Données indisponibles.</p>
      <p className="mt-2 text-sm text-[var(--bz-mute)]">{message}</p>
      <p className="mt-1 text-xs text-[var(--bz-faint)]">
        Aucune donnée de remplacement n'est affichée.
      </p>
      <button type="button" className="bz-btn bz-btn-primary mt-5" onClick={onRetry}>
        <RefreshCw size={15} />
        Réessayer
      </button>
    </div>
  );
}

function FirstOrg({
  onCreate,
  consoleHref,
}: {
  onCreate: (name: string) => Promise<void>;
  consoleHref?: string | undefined;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <div className="mx-auto mb-6 w-fit">
        <Mark />
      </div>
      <h1 className="text-4xl font-semibold tracking-[-.04em]">Quelle entreprise pilotes-tu ?</h1>
      <p className="mt-3 text-[var(--bz-mute)]">
        Un espace par activité. Tu pourras en ajouter d'autres et les voir toutes d'un regard.
      </p>
      <form
        className="mx-auto mt-8 flex max-w-md gap-2 text-left"
        onSubmit={async (e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          setBusy(true);
          setError("");
          try {
            await onCreate(name);
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="flex-1">
          <Label text="Nom de l'activité">
            <input
              name="name"
              required
              maxLength={120}
              className="bz-field"
              placeholder="Ex. : Axium Studios"
            />
          </Label>
        </div>
        <button className="bz-btn bz-btn-signal self-end !py-[11px]" disabled={busy}>
          Créer
        </button>
      </form>
      <div className="mt-3">
        <ErrorLine error={error} />
      </div>
      {consoleHref && (
        <p className="mt-6 text-sm text-[var(--bz-faint)]">
          Tu as un fichier de plan d'entreprise ?{" "}
          <a className="underline" href={consoleHref}>
            Importe-le depuis la console
          </a>
          .
        </p>
      )}
    </div>
  );
}

function AdvisorForm({
  orgId,
  advisor,
  onKeep,
}: {
  orgId: string;
  advisor: Advisor;
  onKeep: (body: string) => Promise<void>;
}) {
  const [q, setQ] = useState(""),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState<{ advice: string; limited: boolean } | null>(null),
    [error, setError] = useState("");
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--bz-mute)]">
        Maximus lit les titres de tes objectifs et missions ouvertes, propose — et ne modifie rien.
        L'appel peut consommer des crédits du service IA.
      </p>
      <Label text="Ta question">
        <textarea
          className="bz-field min-h-24"
          value={q}
          maxLength={2000}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ex. : Sur quoi concentrer l'équipe cette semaine pour atteindre l'objectif clients ?"
        />
      </Label>
      <label className="flex items-start gap-2 text-sm text-[var(--bz-mute)]">
        <input
          type="checkbox"
          className="mt-1"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        J'autorise cet appel et son coût éventuel.
      </label>
      <button
        type="button"
        className="bz-btn bz-btn-primary"
        disabled={busy || !consent || q.trim().length < 3}
        onClick={async () => {
          setBusy(true);
          setError("");
          setAnswer(null);
          try {
            setAnswer(await advisor(orgId, q));
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Sparkles size={15} />
        {busy ? "Analyse…" : "Demander"}
      </button>
      {answer && (
        <div className="space-y-3 rounded-2xl border border-[var(--bz-iris)]/30 bg-[var(--bz-iris)]/[.05] p-4">
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{answer.advice}</p>
          {answer.limited && (
            <p className="text-xs text-[var(--bz-faint)]">
              Contexte partiel : 15 objectifs et 40 missions au maximum.
            </p>
          )}
          <button
            type="button"
            className="bz-btn bz-btn-ghost !text-xs"
            onClick={() =>
              void onKeep("PROPOSITION MAXIMUS — à arbitrer\n" + answer.advice).catch((e) =>
                setError(errorText(e)),
              )
            }
          >
            Garder comme capture à arbitrer
          </button>
        </div>
      )}
      <ErrorLine error={error} />
    </div>
  );
}
