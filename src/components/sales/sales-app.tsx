import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowRight, ArrowUpRight, BarChart3, BookOpen, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Columns3, Crosshair, Globe, MapPin, LogOut, MessageCircleMore, Mic, Phone, PhoneCall, Plus, Search, Sparkles, Sun, Target, TrendingUp, Upload, Users, Pencil, Loader2, Check, Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BiizFooter } from "@/components/biiz-footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BiizBee, BiizSalesLogo } from "./BiizBee";
import { CoachMoment } from "./coach-moment";
import { Aximus } from "./aximus";
import { PartnerAccounts } from "./partners";
import { SalesMomentumVisual, WeekRhythm } from "./sales-visuals";
import { PerformancePulse, SkillGauge } from "./performance-visuals";
import villaAsset from "@/assets/sales-california-villa.webp.asset.json";
import {
  type Account, type CoachCard, COACH_GROUPS, coachCardsForSegment, newSectorCoachSlug, quickCoachForSegment, segmentOpeningQuestion, coachGroupForSlug, EVIDENCE, OUTCOMES, type OutcomeId, PRICING, PRIORITIES, REVIEW_STATUSES, reviewStatusLabel, isCallEligible, leadMapsUrl, STAGES, STAGE_GOAL,
  addDays, delta, findDuplicates, isoDate, mergePlaybook, outcomeLabel, parseCsv, periodStats, qualityBadges, ratioPercent, stageLabel, startOfDay, startOfWeek,
} from "@/lib/sales";

export type Zone = "today" | "prospects" | "call" | "coach" | "pipeline" | "perf";
const ZONES: { id: Zone; label: string; icon: typeof Sun }[] = [
  { id: "today", label: "Aujourd'hui", icon: Sun },
  { id: "prospects", label: "Prospects", icon: Users },
  { id: "call", label: "Prospection", icon: PhoneCall },
  { id: "coach", label: "Coach", icon: BookOpen },
  { id: "pipeline", label: "Pipeline", icon: Columns3 },
  { id: "perf", label: "Performance", icon: BarChart3 },
];

function useSales(wsId: string | null) {
  const on = !!wsId;
  const since = isoDate(addDays(startOfWeek(), -28));
  const accounts = useQuery({ queryKey: ["sales", wsId, "accounts"], enabled: on, queryFn: async () => {
    const { data, error } = await supabase.from("sales_accounts").select("*").eq("workspace_id", wsId!).order("created_at", { ascending: false }).limit(2000);
    if (error) throw error; return data;
  } });
  const activities = useQuery({ queryKey: ["sales", wsId, "activities"], enabled: on, queryFn: async () => {
    const { data, error } = await supabase.from("sales_activities").select("*").eq("workspace_id", wsId!).gte("created_at", since).order("created_at", { ascending: false }).limit(5000);
    if (error) throw error; return data;
  } });
  const actions = useQuery({ queryKey: ["sales", wsId, "actions"], enabled: on, queryFn: async () => {
    const { data, error } = await supabase.from("sales_next_actions").select("*").eq("workspace_id", wsId!).is("done_at", null).order("next_action_date");
    if (error) throw error; return data;
  } });
  const history = useQuery({ queryKey: ["sales", wsId, "history"], enabled: on, queryFn: async () => {
    const { data, error } = await supabase.from("sales_stage_history").select("*").eq("workspace_id", wsId!).gte("created_at", since).order("created_at", { ascending: false }).limit(5000);
    if (error) throw error; return data;
  } });
  const members = useQuery({ queryKey: ["sales", wsId, "members"], enabled: on, queryFn: async () => {
    const { data, error } = await supabase.rpc("list_members", { _ws: wsId! });
    if (error) throw error; return data;
  } });
  const cards = useQuery({ queryKey: ["sales", wsId, "coach"], enabled: on, queryFn: async () => {
    const { data, error } = await supabase.from("sales_coach_cards").select("*").eq("workspace_id", wsId!);
    if (error) throw error; return data;
  } });
  const me = useQuery({ queryKey: ["sales", "me"], queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null });
  const prefs = useQuery({ queryKey: ["sales", wsId, "prefs"], enabled: on && !!me.data, queryFn: async () => {
    const { data, error } = await supabase.from("sales_preferences").select("*").eq("workspace_id", wsId!).eq("user_id", me.data!).maybeSingle();
    if (error) throw error; return data;
  } });
  return { accounts, activities, actions, history, members, cards, me, prefs };
}
type S = ReturnType<typeof useSales>;

export function SalesApp() {
  const qc = useQueryClient();
  const ws = useQuery({ queryKey: ["sales-workspaces"], queryFn: async () => {
    await supabase.rpc("claim_invites");
    const { data, error } = await supabase.from("workspaces").select("id,name").eq("app", "sales").order("created_at");
    if (error) throw error; return data;
  } });
  // Every screen has an address: /sales?zone=<zone>&ws=<workspace>&account=<account>.
  const [entry] = useState(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search));
  const [wsId, setWsId] = useState<string | null>(null);
  const [zone, setZone] = useState<Zone>(() => {
    const z = entry.get("zone");
    return ZONES.some((x) => x.id === z) ? (z as Zone) : "today";
  });
  const [focusId, setFocusId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(() => entry.get("account"));

  useEffect(() => {
    if (wsId || !ws.data?.length) return;
    const wanted = entry.get("ws");
    const saved = ws.data.some((w) => w.id === wanted) ? wanted : localStorage.getItem("biiz:sales:ws");
    setWsId(ws.data.find((w) => w.id === saved)?.id ?? ws.data[0]?.id ?? null);
  }, [ws.data, wsId]);
  useEffect(() => { if (wsId) localStorage.setItem("biiz:sales:ws", wsId); }, [wsId]);

  const [newSpace, setNewSpace] = useState("");
  async function createSpace(e: React.FormEvent) {
    e.preventDefault();
    const name = newSpace.trim().slice(0, 80);
    if (!name) return;
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase.from("workspaces").insert({ name, app: "sales", created_by: u.user!.id }).select("id").single();
    if (error) { toast.error(error.message); return; }
    setNewSpace(""); toast.success(`Espace « ${name} » créé`);
    await qc.invalidateQueries({ queryKey: ["sales-workspaces"] });
    setWsId(data.id);
  }
  const navigate = useNavigate();
  async function signOut() {
    await supabase.auth.signOut();
    toast.success("Vous êtes déconnecté.");
    navigate({ to: "/sales/auth" });
  }
  const s = useSales(wsId);
  const refresh = () => qc.invalidateQueries({ queryKey: ["sales", wsId] });
  const go = (z: Zone) => { setZone(z); window.scrollTo({ top: 0 }); };
  useEffect(() => {
    const url = new URL(window.location.href);
    url.search = zone === "today" ? "" : `?zone=${zone}`;
    window.history.replaceState(window.history.state, "", url);
  }, [zone]);
  const startCall = (id: string) => { setFocusId(id); setDetailId(null); go("call"); };
  useEffect(() => {
    if (!wsId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || target?.matches("input, textarea, select, [contenteditable='true']")) return;
      if (event.key.toLocaleLowerCase("fr") === "n") { event.preventDefault(); setNewOpen(true); }
      if (event.key.toLocaleLowerCase("fr") === "p") { event.preventDefault(); setZone("call"); window.scrollTo({ top: 0 }); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [wsId]);
  const loading = ws.isLoading || s.accounts.isLoading;
  const error = ws.error || s.accounts.error || s.activities.error || s.actions.error;

  return (
    <div className="biiz-sales min-h-screen bg-background pb-24 lg:pb-0 lg:pl-60">
      <aside className="sales-sidebar fixed inset-y-0 left-0 z-30 hidden w-60 flex-col lg:flex">
        <div className="px-5 py-5"><BiizSalesLogo /></div>
        <div className="sales-stripes mx-5 mb-5 h-1 rounded-full" aria-hidden />
        <div className="sales-sidebar-session">
          <p>POSTE DE TRAVAIL</p>
          <Button onClick={() => setNewOpen(true)} disabled={!wsId}><Crosshair /><span>Nouveau prospect</span><kbd>N</kbd></Button>
        </div>
        <nav className="sales-sidebar-nav flex flex-1 flex-col gap-0.5 px-3" aria-label="Sales">
          {ZONES.map((z) => (
            <button key={z.id} onClick={() => go(z.id)} aria-current={zone === z.id ? "page" : undefined} className="sales-nav-item">
              <z.icon className="size-4" />{z.label}
            </button>
          ))}
          <a href="/aujourdhui" className="sales-nav-item mt-auto"><Sun className="size-4" />Aujourd'hui · Maximus</a>
          <button type="button" onClick={signOut} className="sales-nav-item" aria-label="Se déconnecter de BIIZ Sales">
            <LogOut className="size-4" />Déconnexion
          </button>
        </nav>
        <div className="sales-sidebar-principle"><Zap /><p><strong>Smart first. Hard always.</strong><span>Le bon geste, au bon moment.</span></p></div>
        <form onSubmit={createSpace} className="sales-sidebar-create flex gap-1.5 p-3"><Input className="h-9" placeholder="Nouvel espace" value={newSpace} onChange={(e) => setNewSpace(e.target.value)} aria-label="Nouvel espace de vente" /><Button size="icon" variant="outline" type="submit" aria-label="Créer"><Plus /></Button></form>
        <BiizFooter className="biiz-credit--compact" />
      </aside>

      <header className="sales-header sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="sales-stripes h-1 lg:hidden" aria-hidden />
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 lg:px-8">
          <a href="/aujourdhui" className="lg:hidden" aria-label="BIIZ — Aujourd'hui"><BiizSalesLogo size={28} /></a><span className="hidden h-5 w-px bg-border sm:block lg:hidden" />
          <div className="sales-header-title hidden sm:block"><p>BIIZ SALES OS</p><h1>{ZONES.find((z) => z.id === zone)?.label}</h1></div>
          <div className="ml-auto flex items-center gap-2">
            {ws.data && ws.data.length > 0 && (
              <Select value={wsId ?? ""} onValueChange={(v) => { setWsId(v); setFocusId(null); }}>
                <SelectTrigger className="h-9 w-36 sm:w-44" aria-label="Projet"><SelectValue /></SelectTrigger>
                <SelectContent>{ws.data.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
        </div>
      </header>

      <main className="sales-main mx-auto max-w-6xl px-4 py-5 lg:px-8 lg:py-8">
        {error ? <Empty title="Chargement impossible" text={(error as Error).message} action={<Button variant="outline" onClick={refresh}>Réessayer</Button>} />
        : !ws.isLoading && ws.data?.length === 0 ? (
          <div className="mx-auto max-w-sm py-14 text-center">
            <BiizBee size={72} className="mx-auto" />
            <h2 className="mt-5 text-xl font-semibold tracking-tight">Créez votre espace de vente</h2>
            <p className="mt-1 text-sm text-muted-foreground">BIIZ Sales a ses propres espaces, séparés de BIIZ Marketing. Ex. LIVROUM.</p>
            <form onSubmit={createSpace} className="mt-5 flex gap-2"><Input className="h-11" placeholder="Nom de l'espace" value={newSpace} onChange={(e) => setNewSpace(e.target.value)} autoFocus /><Button className="h-11" type="submit">Créer</Button></form>
          </div>
        )
        : loading || !wsId ? <SalesLoading />
        : zone === "today" ? <Today s={s} onAdd={() => setNewOpen(true)} onCall={startCall} onOpen={setDetailId} onStart={() => go("call")} />
        : zone === "prospects" ? <Prospects s={s} wsId={wsId} onAdd={() => setNewOpen(true)} onOpen={setDetailId} refresh={refresh} />
        : zone === "call" ? <Prospection s={s} wsId={wsId} focusId={focusId} setFocusId={setFocusId} refresh={refresh} />
        : zone === "coach" ? <Coach s={s} wsId={wsId} focusId={focusId} refresh={refresh} />
        : zone === "pipeline" ? <Pipeline s={s} onOpen={setDetailId} refresh={refresh} />
        : <Performance s={s} wsId={wsId} refresh={refresh} />}
      </main>

      <BiizFooter className="biiz-credit--line" />

      <nav className="sales-bottom-nav lg:hidden" aria-label="Sales">
        {ZONES.map((z) => (
          <button key={z.id} onClick={() => go(z.id)} aria-current={zone === z.id ? "page" : undefined}>
            <z.icon className="size-5" /><span>{z.label === "Aujourd'hui" ? "Jour" : z.label === "Performance" ? "Perf" : z.label === "Prospection" ? "Appel" : z.label}</span>
          </button>
        ))}
      </nav>

      {wsId && <AccountSheet open={newOpen} onOpenChange={setNewOpen} wsId={wsId} s={s} refresh={refresh} />}
      {wsId && detailId && <DetailSheet id={detailId} onClose={() => setDetailId(null)} wsId={wsId} s={s} refresh={refresh} onCall={startCall} />}
    </div>
  );
}

/* ---------- petits éléments ---------- */
function SalesLoading() {
  return <div className="sales-loading" role="status" aria-label="Chargement de votre espace Sales"><div className="sales-skeleton sales-skeleton--hero" /><div className="sales-skeleton-grid"><div className="sales-skeleton" /><div className="sales-skeleton" /><div className="sales-skeleton" /></div><span className="sr-only">Chargement…</span></div>;
}
function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="sales-empty rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      <BiizBee size={40} className="mx-auto text-muted-foreground" />
      <p className="mt-4 font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
function Metric({ label, value, sub, icon: Icon }: { label: string; value: number | string; sub?: string | null; icon?: typeof Sun }) {
  return (
    <div className="sales-metric">
      <div className="sales-metric-label"><p>{label}</p>{Icon && <span><Icon /></span>}</div>
      <p className="sales-metric-value">{value}</p>
      {sub && <p className="sales-metric-sub">{sub}</p>}
    </div>
  );
}
function StageChip({ stage }: { stage: string }) {
  return <span className="sales-chip" data-stage={stage}>{stageLabel(stage)}</span>;
}
function accountInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toLocaleUpperCase("fr") || "—";
}
function memberName(s: S, id?: string | null) {
  if (!id) return "Non assigné";
  if (id === s.me.data) return "Moi";
  return s.members.data?.find((m) => m.user_id === id)?.email?.split("@")[0] ?? "Membre";
}
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const fmtTime = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/* ---------- 1. Aujourd'hui ---------- */
function Today({ s, onAdd, onCall, onOpen, onStart }: { s: S; onAdd: () => void; onCall: (id: string) => void; onOpen: (id: string) => void; onStart: () => void }) {
  const accounts = s.accounts.data ?? [];
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const today = isoDate(new Date());
  const mine = (s.actions.data ?? []).filter((a) => !a.assignee_id || a.assignee_id === s.me.data);
  const due = mine.filter((a) => a.next_action_date <= today);
  const myActs = (s.activities.data ?? []).filter((a) => a.actor_id === s.me.data);
  const st = periodStats(myActs, (s.history.data ?? []).filter((h) => h.actor_id === s.me.data), startOfDay(), addDays(startOfDay(), 1));
  const week = periodStats(myActs, [], startOfWeek(), addDays(startOfWeek(), 7));
  const goal = s.prefs.data?.weekly_challenge;
  const showGoal = goal && !s.prefs.data?.hide_goals;
  const nextAccount = due[0] ? byId.get(due[0].account_id) : null;
  const dayLabel = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="sales-today">
      <section className="sales-command" aria-labelledby="sales-command-title">
        <div className="sales-command-copy">
          <p className="sales-command-eyebrow"><span />SESSION DU JOUR · {dayLabel}</p>
          <h2 id="sales-command-title">Le prochain geste.<br /><em>Puis le suivant.</em></h2>
          <p className="sales-command-subtitle">{due.length ? <><strong>{due.length} action{due.length > 1 ? "s" : ""} à traiter.</strong>{nextAccount ? ` Commence par ${nextAccount.name}, le reste attend.` : ""}</> : "Zéro retard. Choisis ton prochain contact et garde une longueur d’avance, sans te disperser."}</p>
          <div className="sales-command-actions">
            <Button className="sales-command-primary" onClick={nextAccount ? () => onCall(nextAccount.id) : onStart}><PhoneCall />{nextAccount ? "Traiter la priorité" : "Ouvrir ma file"}<ArrowRight /></Button>
            <Button variant="ghost" className="sales-command-secondary" onClick={onAdd}><Plus />Nouveau prospect</Button>
          </div>
        </div>
        <SalesMomentumVisual actions={due.length} />
        <footer><span>SMART FIRST. HARD ALWAYS.</span><span>CALME · PRÉCISION · SUIVI</span></footer>
      </section>

      <div className="sales-metrics" aria-label="Mon activité aujourd’hui">
        <Metric label="Appels" value={st.calls} sub="aujourd’hui" icon={PhoneCall} />
        <Metric label="Conversations utiles" value={st.useful} sub="aujourd’hui" icon={MessageCircleMore} />
        <Metric label="R2 pris" value={st.r2Taken} sub="aujourd’hui" icon={Target} />
      </div>

      <div className="sales-today-grid">
        <div className="sales-today-main">
          <section className="sales-section" aria-labelledby="sales-priorities-title">
            <header className="sales-section-header"><div><p className="sales-section-kicker">EXÉCUTION</p><h2 id="sales-priorities-title">À faire maintenant</h2></div><span className="sales-section-count">{due.length}</span></header>
            {due.length === 0 ? (
              <div className="sales-clear-state">
                <span className="sales-clear-icon"><CheckCircle2 /></span>
                <div><p>Zéro retard. Le terrain est libre.</p><span>Avance sur un nouveau contact plutôt que de remplir la journée.</span></div>
                <Button variant="outline" onClick={onStart}>Choisir un prospect<ArrowUpRight /></Button>
              </div>
            ) : (
              <ol className="sales-task-list">
                {due.map((a, index) => { const acc = byId.get(a.account_id); if (!acc) return null; const late = a.next_action_date < today; return (
                  <li key={a.id} data-priority={index === 0 ? "true" : undefined}>
                    <span className="sales-task-index">{String(index + 1).padStart(2, "0")}</span>
                    <button className="sales-task-account" onClick={() => onOpen(acc.id)}>
                      <span className="sales-account-avatar">{accountInitials(acc.name)}</span>
                      <span><strong>{acc.name}</strong><small>{a.label} · <span className={late ? "sales-late" : ""}>{late ? `En retard · ${fmtDate(a.next_action_date)}` : "Aujourd’hui"}</span></small></span>
                    </button>
                    <Button size="sm" onClick={() => onCall(acc.id)}><PhoneCall />Traiter</Button>
                  </li>
                ); })}
              </ol>
            )}
          </section>

          <section className="sales-section" aria-labelledby="sales-recent-title">
            <header className="sales-section-header"><div><p className="sales-section-kicker">MÉMOIRE TERRAIN</p><h2 id="sales-recent-title">Derniers contacts</h2></div><Clock3 /></header>
            {(s.activities.data ?? []).length === 0 ? <Empty title="Aucun appel enregistré" text="Après chaque appel, note le résultat dans Prospection : il apparaîtra ici." /> : (
              <ul className="sales-activity-list">
                {(s.activities.data ?? []).slice(0, 6).map((a) => {
                  const name = byId.get(a.account_id)?.name ?? "Prospect";
                  return <li key={a.id}><button onClick={() => onOpen(a.account_id)}>
                    <span className="sales-account-avatar">{accountInitials(name)}</span>
                    <span className="sales-activity-copy"><strong>{name}</strong><small>{a.note || "Résultat enregistré sans note"}</small></span>
                    <span className="sales-outcome" data-outcome={a.outcome}>{outcomeLabel(a.outcome)}</span>
                    <time dateTime={a.created_at}>{fmtTime(a.created_at)}</time>
                    <ChevronRight />
                  </button></li>;
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="sales-today-rail" aria-label="Rythme personnel">
          {showGoal && (
            <section className="sales-goal">
              <div><p className="sales-section-kicker">DÉFI PERSONNEL</p><h2>Ma semaine</h2></div>
              <p><strong>{week.calls}</strong><span> / {goal} appels</span></p>
              <div className="sales-goal-track" role="progressbar" aria-label="Progression du défi personnel" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(week.calls, goal)}><div className="sales-lime-bar" style={{ width: `${Math.min(100, (week.calls / goal) * 100)}%` }} /></div>
              <small>Un repère choisi par toi, jamais une injonction.</small>
            </section>
          )}
          <WeekRhythm activities={myActs} />
        </aside>
      </div>
    </div>
  );
}

/* ---------- 2. Prospects ---------- */
function Prospects({ s, wsId, onAdd, onOpen, refresh }: { s: S; wsId: string; onAdd: () => void; onOpen: (id: string) => void; refresh: () => void }) {
  const [q, setQ] = useState("");
  const [stage, setStage] = useState("all");
  const [prio, setPrio] = useState("all");
  const [sector, setSector] = useState("all");
  const [review, setReview] = useState("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const accounts = s.accounts.data ?? [];
  const segments = Array.from(new Set(accounts.map((account) => account.segment?.trim()).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "fr"));
  const list = accounts.filter((a) => {
    const t = q.trim().toLowerCase();
    if (t && ![a.name, a.city, a.segment, a.phone].some((v) => v?.toLowerCase().includes(t))) return false;
    if (stage !== "all" && a.stage !== stage) return false;
    if (prio !== "all" && a.priority !== prio) return false;
    if (sector !== "all" && a.segment?.trim() !== sector) return false;
    if (review !== "all" && a.review_status !== review) return false;
    return true;
  }).sort((a, b) => {
    const reviewRank = (x: Account) => x.review_status === "a_prospecter" ? 0 : 1;
    const prioRank = (x: Account) => x.priority ? Number(x.priority.slice(1)) : 5;
    return reviewRank(a) - reviewRank(b) || prioRank(a) - prioRank(b) || a.name.localeCompare(b.name, "fr");
  });

  async function importCsv(f: File) {
    setImporting(true);
    try {
      const rows = parseCsv(await f.text());
      if (!rows.length) { toast.error("Fichier illisible : il faut une colonne « nom »."); return; }
      const seen: Pick<Account, "id" | "name" | "phone">[] = [...accounts];
      const fresh = rows.filter((r) => { if (findDuplicates(seen, r.name!, r.phone).length) return false; seen.push({ id: crypto.randomUUID(), name: r.name!, phone: r.phone ?? null }); return true; });
      if (!fresh.length) { toast.info(`${rows.length} lignes lues, toutes déjà présentes.`); return; }
      const uid = s.me.data!;
      const { error } = await supabase.from("sales_accounts").insert(fresh.map((r) => ({ ...r, name: r.name!, workspace_id: wsId, created_by: uid, source: r.source ?? "import CSV", evidence: "public" })));
      if (error) throw error;
      toast.success(`${fresh.length} prospects importés · ${rows.length - fresh.length} doublons ignorés`);
      refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setImporting(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-11 pl-9" placeholder="Nom, ville, segment, téléphone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" /></div>
        <Button className="h-11" onClick={onAdd}><Plus /><span className="hidden sm:inline">Nouveau</span></Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Select value={stage} onValueChange={setStage}><SelectTrigger className="h-9 w-36" aria-label="Étape"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Toutes étapes</SelectItem>{STAGES.map((x) => <SelectItem key={x.id} value={x.id}>{x.label}</SelectItem>)}</SelectContent></Select>
        <Select value={prio} onValueChange={setPrio}><SelectTrigger className="h-9 w-32" aria-label="Priorité"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Priorités</SelectItem>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select>
        <Select value={sector} onValueChange={setSector}><SelectTrigger className="h-9 w-40" aria-label="Secteur marchand"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Tous secteurs</SelectItem>{segments.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        <Select value={review} onValueChange={setReview}><SelectTrigger className="h-9 w-44" aria-label="Statut de revue"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Toutes les fiches</SelectItem>{REVIEW_STATUSES.map((x) => <SelectItem key={x.id} value={x.id}>{x.label}</SelectItem>)}</SelectContent></Select>
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} />
        <Button variant="outline" size="sm" className="ml-auto h-9" disabled={importing} onClick={() => fileRef.current?.click()} title="Colonnes : nom, téléphone, ville, site, segment, priorité, source">{importing ? <Loader2 className="animate-spin" /> : <Upload />}Import CSV</Button>
      </div>
      <p className="text-xs text-muted-foreground">{list.length} sur {accounts.length} prospects</p>
      {accounts.length === 0 ? <Empty title="Aucun prospect" text="Ajoute ton premier commerce, ou importe un CSV (colonnes nom, téléphone, ville…)." action={<Button onClick={onAdd}><Plus />Ajouter</Button>} />
      : list.length === 0 ? <Empty title="Aucun résultat" text="Modifie la recherche ou les filtres." />
      : (
        <ul className="divide-y rounded-xl border bg-card">
          {list.map((a) => (
            <li key={a.id} className="flex items-center gap-3 p-3">
              <button className="sales-prospect-open min-w-0 flex-1 text-left" onClick={() => onOpen(a.id)}>
                <span className="sales-account-avatar">{accountInitials(a.name)}</span>
                <span className="min-w-0"><span className="flex items-center gap-2 truncate font-medium">{a.priority && <span className="sales-prio">{a.priority}</span>}{a.name}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{[a.city, a.segment, memberName(s, a.owner_id), a.last_activity_at ? `vu ${fmtDate(a.last_activity_at)}` : "jamais contacté"].filter(Boolean).join(" · ")}</span></span>
              </button>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {a.review_status !== "a_prospecter" && <span className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">{reviewStatusLabel(a.review_status)}</span>}
                <StageChip stage={a.stage} />
              </div>
              {isCallEligible(a) && <a href={`tel:${a.phone}`} aria-label={`Appeler ${a.name}`}><Button size="icon" variant="ghost"><Phone /></Button></a>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Form = { name: string; phone: string; website: string; city: string; segment: string; priority: string; review_status: string; owner_id: string; source: string; evidence: string; amount: string; notes: string };
const toForm = (a?: Account | null): Form => ({ name: a?.name ?? "", phone: a?.phone ?? "", website: a?.website ?? "", city: a?.city ?? "", segment: a?.segment ?? "", priority: a?.priority ?? "none", review_status: a?.review_status ?? "a_prospecter", owner_id: a?.owner_id ?? "me", source: a?.source ?? "", evidence: a?.evidence ?? "public", amount: a?.amount != null ? String(a.amount) : "", notes: a?.notes ?? "" });

function AccountForm({ initial, s, wsId, onDone }: { initial?: Account | null; s: S; wsId: string; onDone: () => void }) {
  const [f, setF] = useState<Form>(toForm(initial));
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const dups = f.name.trim().length > 1 ? findDuplicates(s.accounts.data ?? [], f.name, f.phone, initial?.id) : [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const name = f.name.trim();
    if (!name) { toast.error("Le nom est obligatoire."); return; }
    if (f.website && !/^https?:\/\//i.test(f.website.trim())) { toast.error("Le site doit commencer par http:// ou https://"); return; }
    const amount = f.amount.trim() ? Number(f.amount.replace(",", ".")) : null;
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) { toast.error("Montant invalide."); return; }
    if (dups.length && !confirm(`« ${dups[0]?.name} » existe déjà (même nom ou téléphone). Enregistrer quand même ?`)) return;
    setBusy(true);
    const row = {
      name: name.slice(0, 160), phone: f.phone.trim() || null, website: f.website.trim() || null, city: f.city.trim() || null, segment: f.segment.trim() || null,
      priority: f.priority === "none" ? null : f.priority, review_status: f.review_status, owner_id: f.owner_id === "none" ? null : f.owner_id === "me" ? s.me.data! : f.owner_id,
      source: f.source.trim() || null, evidence: f.evidence, amount, notes: f.notes.trim() || null,
    };
    const { error } = initial
      ? await supabase.from("sales_accounts").update(row).eq("id", initial.id)
      : await supabase.from("sales_accounts").insert({ ...row, workspace_id: wsId, created_by: s.me.data! });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(initial ? "Prospect mis à jour" : "Prospect ajouté");
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <Field label="Nom *"><Input value={f.name} onChange={set("name")} maxLength={160} autoFocus={!initial} required /></Field>
      {dups.length > 0 && <p className="rounded-md bg-secondary px-3 py-2 text-xs">Doublon possible : <b>{dups.map((d) => d.name).join(", ")}</b></p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Téléphone"><Input type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} maxLength={30} /></Field>
        <Field label="Ville"><Input value={f.city} onChange={set("city")} maxLength={80} /></Field>
      </div>
      <Field label="Site web"><Input type="url" placeholder="https://" value={f.website} onChange={set("website")} maxLength={300} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Segment"><Input placeholder="Fleuriste, librairie, animalerie…" value={f.segment} onChange={set("segment")} maxLength={60} /></Field>
        <Field label="Priorité"><Select value={f.priority} onValueChange={(v) => setF({ ...f, priority: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Non renseignée</SelectItem>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select></Field>
      </div>
      <Field label="Statut de revue — indépendant de l'étape commerciale">
        <Select value={f.review_status} onValueChange={(v) => setF({ ...f, review_status: v })}>
          <SelectTrigger className="h-11" aria-label="Statut de revue du prospect"><SelectValue /></SelectTrigger>
          <SelectContent>{REVIEW_STATUSES.map((x) => <SelectItem key={x.id} value={x.id}>{x.label}</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Les fiches restent dans BIIZ. Seul « À prospecter » active la file d'appels ; les autres statuts demandent un examen.</p>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Responsable"><Select value={f.owner_id} onValueChange={(v) => setF({ ...f, owner_id: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="me">Moi</SelectItem><SelectItem value="none">Personne</SelectItem>{(s.members.data ?? []).filter((m) => m.user_id !== s.me.data).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.email}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Source"><Input placeholder="Terrain, Google Maps…" value={f.source} onChange={set("source")} maxLength={80} /></Field>
      </div>
      <Field label="Niveau de preuve"><div className="grid grid-cols-3 gap-1.5">{EVIDENCE.map((e) => <button type="button" key={e.id} title={e.hint} onClick={() => setF({ ...f, evidence: e.id })} className="sales-seg" aria-pressed={f.evidence === e.id}>{e.label}</button>)}</div></Field>
      {initial && <Field label="Montant prospectif (€, facultatif)"><Input inputMode="decimal" value={f.amount} onChange={set("amount")} /></Field>}
      <Field label="Notes et sources"><Textarea rows={7} value={f.notes} onChange={set("notes")} maxLength={10000} /></Field>
      <Button type="submit" className="h-12 w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Enregistrer</Button>
    </form>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}

function AccountSheet({ open, onOpenChange, wsId, s, refresh }: { open: boolean; onOpenChange: (o: boolean) => void; wsId: string; s: S; refresh: () => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="biiz-sales w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>Nouveau prospect</SheetTitle></SheetHeader>
        <div className="px-4 pb-6">{open && <AccountForm s={s} wsId={wsId} onDone={() => { onOpenChange(false); refresh(); }} />}</div>
      </SheetContent>
    </Sheet>
  );
}

function DetailSheet({ id, onClose, wsId, s, refresh, onCall }: { id: string; onClose: () => void; wsId: string; s: S; refresh: () => void; onCall: (id: string) => void }) {
  const a = s.accounts.data?.find((x) => x.id === id);
  const [edit, setEdit] = useState(false);
  const contacts = useQuery({ queryKey: ["sales", wsId, "contacts", id], queryFn: async () => {
    const { data, error } = await supabase.from("sales_contacts").select("*").eq("account_id", id).order("created_at");
    if (error) throw error; return data;
  } });
  const timeline = useQuery({ queryKey: ["sales", wsId, "timeline", id], queryFn: async () => {
    const [acts, hist] = await Promise.all([
      supabase.from("sales_activities").select("*").eq("account_id", id).order("created_at", { ascending: false }).limit(50),
      supabase.from("sales_stage_history").select("*").eq("account_id", id).order("created_at", { ascending: false }).limit(50),
    ]);
    if (acts.error) throw acts.error; if (hist.error) throw hist.error;
    return [...acts.data.map((x) => ({ at: x.created_at, text: `${outcomeLabel(x.outcome)}${x.note ? ` — ${x.note}` : ""}`, who: x.actor_id })),
      ...hist.data.map((x) => ({ at: x.created_at, text: x.from_stage ? `${stageLabel(x.from_stage)} → ${stageLabel(x.to_stage)}` : "Créé", who: x.actor_id }))].sort((p, q) => q.at.localeCompare(p.at));
  } });
  const [cName, setCName] = useState(""); const [cRole, setCRole] = useState(""); const [cDec, setCDec] = useState(false);
  async function addContact(e: React.FormEvent) {
    e.preventDefault(); if (!cName.trim()) return;
    const { error } = await supabase.from("sales_contacts").insert({ workspace_id: wsId, account_id: id, name: cName.trim().slice(0, 120), role: cRole.trim() || null, is_decision_maker: cDec, created_by: s.me.data! });
    if (error) { toast.error(error.message); return; }
    setCName(""); setCRole(""); setCDec(false); void contacts.refetch();
  }
  async function remove() {
    if (!a || !confirm(`Supprimer « ${a.name} » et tout son historique ?`)) return;
    const { error } = await supabase.from("sales_accounts").delete().eq("id", a.id);
    if (error) toast.error(error.message); else { toast.success("Prospect supprimé"); onClose(); refresh(); }
  }
  const next = s.actions.data?.find((x) => x.account_id === id);
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="biiz-sales w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle className="pr-6">{a?.name ?? "Prospect"}</SheetTitle></SheetHeader>
        {!a ? <p className="px-4 text-sm text-muted-foreground">Prospect introuvable.</p> : edit ? (
          <div className="px-4 pb-6"><AccountForm initial={a} s={s} wsId={wsId} onDone={() => { setEdit(false); refresh(); }} /><Button variant="ghost" className="mt-2 w-full" onClick={() => setEdit(false)}>Annuler</Button></div>
        ) : (
          <div className="space-y-5 px-4 pb-8">
            <div className="flex flex-wrap items-center gap-2"><StageChip stage={a.stage} />{a.priority && <span className="sales-prio">{a.priority}</span>}<span className="rounded border px-2 py-1 text-[11px] text-muted-foreground">{reviewStatusLabel(a.review_status)}</span><span className="text-xs text-muted-foreground">Preuve : {EVIDENCE.find((e) => e.id === a.evidence)?.label}</span></div>
            <div className="grid grid-cols-2 gap-2">
              {a.phone ? <a href={`tel:${a.phone}`}><Button variant="outline" className="h-11 w-full"><Phone />Appeler</Button></a> : <Button variant="outline" className="h-11" disabled><Phone />Pas de n°</Button>}
              <Button className="h-11" onClick={() => onCall(a.id)}><PhoneCall />Noter un appel</Button>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {[["Téléphone", a.phone], ["Ville", a.city], ["Segment", a.segment], ["Responsable", memberName(s, a.owner_id)], ["Source", a.source], ["Montant prospectif", a.amount != null ? `${a.amount} €` : null], ["Prochaine action", next ? `${next.label} · ${fmtDate(next.next_action_date)}` : null], ["Dernier contact", a.last_activity_at ? fmtTime(a.last_activity_at) : "Jamais"]].map(([k, v]) => v ? <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="truncate">{v}</dd></div> : null)}
            </dl>
            {a.website && <a className="flex items-center gap-2 text-sm underline underline-offset-4" href={a.website} target="_blank" rel="noopener noreferrer"><Globe className="size-4" />{a.website.replace(/^https?:\/\//, "")}</a>}
            {leadMapsUrl(a.notes) && <a className="flex items-center gap-2 text-sm underline underline-offset-4" href={leadMapsUrl(a.notes)!} target="_blank" rel="noopener noreferrer"><MapPin className="size-4" />Voir l'emplacement Google Maps</a>}
            {a.review_status !== "a_prospecter" && <p className="rounded-lg border px-3 py-2 text-xs text-muted-foreground">Cette fiche est conservée pour vérification. Pour la faire revenir dans la file d'appels, modifiez son statut de revue en « À prospecter ».</p>}
            {a.notes && <p className="whitespace-pre-wrap rounded-lg bg-secondary/60 p-3 text-sm">{a.notes}</p>}
            <section>
              <h3 className="sales-h2">Contacts</h3>
              <ul className="space-y-1 text-sm">{(contacts.data ?? []).map((c) => <li key={c.id}>{c.name}{c.role && <span className="text-muted-foreground"> · {c.role}</span>}{c.is_decision_maker && <span className="sales-chip ml-2" data-stage="qualifie">Décideur</span>}</li>)}</ul>
              <form onSubmit={addContact} className="mt-2 flex flex-wrap gap-2"><Input className="h-9 min-w-0 flex-1" placeholder="Nom" value={cName} onChange={(e) => setCName(e.target.value)} /><Input className="h-9 w-28" placeholder="Rôle" value={cRole} onChange={(e) => setCRole(e.target.value)} /><label className="flex items-center gap-1.5 text-xs"><Switch checked={cDec} onCheckedChange={setCDec} />Décideur</label><Button size="sm" variant="outline" type="submit"><Plus />Ajouter</Button></form>
            </section>
            <section>
              <h3 className="sales-h2">Historique</h3>
              {timeline.isLoading ? <Loader2 className="animate-spin text-muted-foreground" /> : (
                <ol className="space-y-2 border-l pl-4 text-sm">{(timeline.data ?? []).map((t, i) => <li key={i}><p>{t.text}</p><p className="text-xs text-muted-foreground">{fmtTime(t.at)} · {memberName(s, t.who)}</p></li>)}</ol>
              )}
            </section>
            <div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={() => setEdit(true)}><Pencil />Modifier</Button><Button variant="ghost" className="text-destructive" onClick={remove}>Supprimer</Button></div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/* ---------- 3. Prospection ---------- */
function Prospection({ s, wsId, focusId, setFocusId, refresh }: { s: S; wsId: string; focusId: string | null; setFocusId: (id: string | null) => void; refresh: () => void }) {
  const accounts = s.accounts.data ?? [];
  const segments = Array.from(new Set(accounts.map((account) => account.segment?.trim()).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "fr"));
  const [sectorFilter, setSectorFilter] = useState("all");
  const [sectorReady, setSectorReady] = useState(false);
  useEffect(() => {
    setSectorReady(false);
    setSectorFilter(localStorage.getItem(`biiz:sales:sector:${wsId}`) || "all");
    setSectorReady(true);
  }, [wsId]);
  useEffect(() => {
    if (sectorReady) localStorage.setItem(`biiz:sales:sector:${wsId}`, sectorFilter);
  }, [sectorReady, sectorFilter, wsId]);
  const today = isoDate(new Date());
  const queue = useMemo(() => {
    const dueIds = new Set((s.actions.data ?? []).filter((a) => a.next_action_date <= today).map((a) => a.account_id));
    const openIds = new Set((s.actions.data ?? []).map((a) => a.account_id));
    const rank = (a: Account) => (dueIds.has(a.id) ? 0 : !openIds.has(a.id) && !a.last_activity_at ? 1 : 2) * 10 + (a.priority ? Number(a.priority[1]) : 4);
    return accounts.filter((a) =>
      (sectorFilter === "all" || a.segment?.trim() === sectorFilter)
      && isCallEligible(a)
      && (dueIds.has(a.id) || !openIds.has(a.id))
    ).sort((x, y) => rank(x) - rank(y));
  }, [accounts, s.actions.data, today, sectorFilter]);
  const acc = accounts.find((a) => a.id === focusId) ?? queue[0];
  useEffect(() => {
    const focused = accounts.find((account) => account.id === focusId);
    if (focused?.segment?.trim() && sectorReady && sectorFilter !== "all" && sectorFilter !== focused.segment.trim()) {
      setSectorFilter(focused.segment.trim());
    }
  }, [accounts, focusId, sectorReady]);
  const guided = (s.prefs.data?.mode ?? "accompagne") === "accompagne";
  // Les deux écrans lisent les mêmes cartes : les personnalisations d'équipe s'appliquent partout.
  const coachCards = coachCardsForSegment(mergePlaybook((s.cards.data ?? []) as CoachCard[]), acc?.segment);
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachSlug, setCoachSlug] = useState<string | null>(null);
  const [recenter, setRecenter] = useState(false);
  const selectedCoach = coachCards.find((c) => c.slug === coachSlug);
  const [outcome, setOutcome] = useState<OutcomeId | null>(null);
  const [note, setNote] = useState("");
  const [nextDate, setNextDate] = useState<string>("");
  const [nextLabel, setNextLabel] = useState("Rappeler");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOutcome(null); setNote(""); setNextDate(""); setNextLabel("Rappeler"); setCoachOpen(false); setCoachSlug(null); setRecenter(false); }, [acc?.id]);
  useEffect(() => {
    if (outcome === "pas_repondu" || outcome === "decideur_absent") { setNextDate(isoDate(addDays(new Date(), 1))); setNextLabel("Rappeler"); }
    else if (outcome === "r2") { setNextLabel("R2"); }
    else if (outcome === "refus") setNextDate("");
  }, [outcome]);

  if (!acc) return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Select value={sectorFilter} onValueChange={setSectorFilter}>
        <SelectTrigger className="h-11" aria-label="Changer de secteur"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Tous les commerces</SelectItem>{segments.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
      </Select>
      <Empty title="File vide pour ce secteur" text="Aucun lead à appeler maintenant dans la campagne sélectionnée. Change de secteur ou ajoute un prospect." />
    </div>
  );
  const idx = queue.findIndex((a) => a.id === acc.id);

  async function save() {
    if (!outcome || !acc) return;
    setBusy(true);
    const { error } = await supabase.rpc("sales_log_call", { _account: acc.id, _outcome: outcome, _note: note.slice(0, 1000), _next_date: (nextDate || null) as string, _next_label: nextLabel.slice(0, 120) });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(nextDate ? `Enregistré · prochaine action le ${fmtDate(nextDate)}` : "Appel enregistré");
    const nextAcc = queue.find((a, i) => i > idx) ?? null;
    setFocusId(nextAcc?.id ?? null);
    refresh();
  }
  const quick = [["Demain", 1], ["Dans 3 j", 3], ["Dans 1 sem.", 7]] as const;

  return (
    <div className="sales-prospection mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-3 rounded-lg border bg-card p-3">
        <label className="shrink-0 text-xs font-medium" htmlFor="sales-call-segment">Campagne</label>
        <Select value={sectorFilter} onValueChange={(value) => { setSectorFilter(value); setFocusId(null); }}>
          <SelectTrigger id="sales-call-segment" className="h-10 flex-1" aria-label="Campagne de prospection par secteur"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Tous les commerces</SelectItem>{segments.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
        </Select>
        <span className="text-xs tabular-nums text-muted-foreground">{queue.length} à traiter</span>
      </div>
      <div className="sales-queue-nav flex items-center justify-between text-xs text-muted-foreground">
        <span>{idx >= 0 ? `${idx + 1} / ${queue.length} dans la file` : "Hors file"}</span>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label="Précédent" disabled={idx <= 0} onClick={() => setFocusId(queue[idx - 1]?.id ?? null)}><ChevronLeft /></Button>
          <Button size="icon" variant="ghost" aria-label="Suivant" disabled={idx < 0 || idx >= queue.length - 1} onClick={() => setFocusId(queue[idx + 1]?.id ?? null)}><ChevronRight /></Button>
        </div>
      </div>
      <article className="sales-card sales-call-card">
        <p className="sales-section-kicker">CONTACT EN COURS · {String(idx >= 0 ? idx + 1 : 1).padStart(2, "0")}</p>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div className="min-w-0"><h2 className="truncate text-xl font-semibold tracking-tight">{acc.name}</h2><p className="mt-0.5 text-sm text-muted-foreground">{[acc.city, acc.segment, acc.priority].filter(Boolean).join(" · ") || "—"}</p></div>
          <StageChip stage={acc.stage} />
        </div>
        <div className="sales-call-objective mt-4 rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Objectif de l'appel</p>
          <p className="mt-1 text-sm">{STAGE_GOAL[acc.stage]}</p>
          {acc.review_status !== "a_prospecter" && <p className="mt-2 text-xs font-medium text-muted-foreground">Revue : {reviewStatusLabel(acc.review_status)}. À confirmer avant prospection.</p>}
          {leadMapsUrl(acc.notes) && <a href={leadMapsUrl(acc.notes)!} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs underline"><MapPin className="size-3.5" />Voir l'emplacement</a>}
          {(() => {
            const lines = (acc.notes ?? "").split("\n");
            const extract = (prefix: string) => lines.find((line) => line.startsWith(prefix))?.slice(prefix.length).trim() || null;
            const verified = extract("Fait vérifié — ") || extract("Fait extrait — ");
            const question = extract("Question d’ouverture — ") || extract("Question d'ouverture — ");
            const opportunity = extract("Piste commerciale à confirmer — ") || extract("Hypothèse à vérifier — ");
            return (
              <div className="mt-2 space-y-2">
                {verified && <p className="text-xs"><strong>Indice public extrait :</strong> {verified}</p>}
                {guided && <p className="text-xs"><strong>Question à poser :</strong> « {question || segmentOpeningQuestion(acc.segment)} »</p>}
                {opportunity && <p className="text-xs text-muted-foreground"><strong>Hypothèse à vérifier :</strong> {opportunity}</p>}
              </div>
            );
          })()}
        </div>
        {acc.phone ? <a href={`tel:${acc.phone}`} className="mt-4 block"><Button size="lg" className="sales-call-button h-14 w-full text-base"><Phone /><span>Appeler</span><strong>{acc.phone}</strong><ArrowUpRight /></Button></a>
          : <p className="mt-4 rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground">Pas de téléphone renseigné.</p>}
        {guided && <p className="mt-2 text-center text-[11px] text-muted-foreground">L'appel n'est enregistré qu'une fois le résultat choisi ci-dessous.</p>}
      </article>

      <section className="sales-card sales-live-help" aria-label="Aide commerciale pendant l'appel">
        <Button variant="ghost" className="h-auto min-h-11 w-full justify-between gap-3 whitespace-normal px-0 text-left" aria-expanded={coachOpen} aria-controls="sales-call-coach" onClick={() => { setCoachOpen((v) => !v); setCoachSlug(null); }}>
          <span className="flex items-center gap-2 text-sm font-semibold"><BookOpen className="size-4" />Une réponse à trouver ?</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">{coachOpen ? "Masquer" : "Voir les situations"}<ChevronRight className={coachOpen ? "size-4 rotate-90" : "size-4"} /></span>
        </Button>
        <Button variant="ghost" size="sm" className="sales-recenter-button mt-1 h-11" aria-expanded={recenter} onClick={() => setRecenter((value) => !value)}><span aria-hidden />Je me recentre</Button>
        {recenter && <div className="mt-2 space-y-2 border-l-2 sales-lime-border pl-3" role="region" aria-label="Retrouver son calme"><p className="text-sm font-medium">Tu n’as pas à convaincre à tout prix.</p><p className="text-sm text-muted-foreground">Pose les pieds. Relâche les épaules. Une respiration tranquille, puis une seule question.</p><p className="text-xs text-muted-foreground">{coachCards.find((c) => c.slug === "posture")?.goal}</p><Button variant="ghost" size="sm" className="h-11" onClick={() => setRecenter(false)}>Revenir à l’échange</Button></div>}
        {coachOpen && (
          <div id="sales-call-coach" className="mt-4 space-y-3 border-t pt-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quickCoachForSegment(acc.segment).map(({ slug, label }) => (
                <Button key={slug} variant="ghost" className="sales-seg min-h-11 whitespace-normal text-left" aria-pressed={coachSlug === slug} onClick={() => setCoachSlug((old) => old === slug ? null : slug)}>{label}</Button>
              ))}
            </div>
            {selectedCoach && (
              <div className="border-t pt-4 text-sm" role="region" aria-label={selectedCoach.title}>
                <p className="mb-3 font-semibold">{selectedCoach.title}</p>
                <CoachMoment key={selectedCoach.slug} card={selectedCoach} live />
                <Button variant="ghost" size="sm" className="mt-3 h-11" onClick={() => setCoachSlug(null)}>Fermer le conseil</Button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="sales-card sales-result-card space-y-4">
        <div>
          <p className="sales-section-kicker">APRÈS L’ÉCHANGE</p>
          <p className="mb-2 mt-1 text-sm font-medium">Résultat</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{OUTCOMES.map((o) => <button key={o.id} className="sales-seg h-12" aria-pressed={outcome === o.id} onClick={() => setOutcome(o.id)}>{o.label}</button>)}</div>
        </div>
        <Textarea rows={2} placeholder="Note courte (ce que tu as appris)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} aria-label="Note" />
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><CalendarClock className="size-4" />Prochaine action</p>
          <div className="flex flex-wrap gap-2">
            {quick.map(([l, d]) => { const v = isoDate(addDays(new Date(), d)); return <button key={l} className="sales-seg h-10 px-3" aria-pressed={nextDate === v} onClick={() => setNextDate(v)}>{l}</button>; })}
            {outcome !== "r2" && <button className="sales-seg h-10 px-3" aria-pressed={!nextDate} onClick={() => setNextDate("")}>Aucune</button>}
            <Input type="date" className="h-10 w-40" value={nextDate} min={today} onChange={(e) => setNextDate(e.target.value)} aria-label="Date précise" />
          </div>
          {outcome === "r2" && !nextDate && <p className="mt-2 text-xs font-medium text-destructive">Un R2 doit avoir une date de rendez-vous.</p>}
          {outcome === "repondu" && <p className="mt-2 text-xs text-muted-foreground">Date facultative. Les actions déjà prévues plus tard restent en place.</p>}
          {nextDate && <Input className="mt-2 h-10" value={nextLabel} onChange={(e) => setNextLabel(e.target.value)} maxLength={120} aria-label="Intitulé de l'action" />}
        </div>
        <Button size="lg" className="h-12 w-full" disabled={!outcome || busy || (outcome === "r2" && !nextDate)} onClick={save}>{busy ? <Loader2 className="animate-spin" /> : <Check />}Enregistrer et suivant</Button>
      </section>
    </div>
  );
}

/* ---------- 4. Coach ---------- */
function Coach({ s, wsId, focusId, refresh }: { s: S; wsId: string; focusId: string | null; refresh: () => void }) {
  const focusedSegment = (s.accounts.data ?? []).find((account) => account.id === focusId)?.segment ?? "";
  const [segment, setSegment] = useState(focusedSegment);
  const allCards = mergePlaybook((s.cards.data ?? []) as CoachCard[]);
  const cards = coachCardsForSegment(allCards, segment);
  const knownSegments = Array.from(new Set((s.accounts.data ?? []).map((account) => account.segment?.trim()).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "fr"));
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("fr");
  const filteredCards = query ? cards.filter((c) => [c.title, c.advice, c.next_question, c.goal, c.listen].some((v) => v?.toLocaleLowerCase("fr").includes(query))) : cards;
  const groups = COACH_GROUPS.map((g) => ({ ...g, cards: filteredCards.filter((c) => coachGroupForSlug(c.slug) === g.id) })).filter((g) => g.cards.length > 0);
  const [i, setI] = useState<number | null>(null);
  const [edit, setEdit] = useState<CoachCard | null>(null);
  const [busy, setBusy] = useState(false);
  const card = i !== null ? cards[i] : null;

  async function saveCard(e: React.FormEvent) {
    e.preventDefault(); if (!edit) return;
    if (!edit.title.trim() || !edit.advice.trim()) { toast.error("Titre et conseil obligatoires."); return; }
    setBusy(true);
    const row = { title: edit.title.trim(), advice: edit.advice.trim(), next_question: edit.next_question?.trim() || null, goal: edit.goal?.trim() || null, listen: edit.listen?.trim() || null, position: edit.position, updated_by: s.me.data! };
    const { error } = edit.id ? await supabase.from("sales_coach_cards").update(row).eq("id", edit.id)
      : await supabase.from("sales_coach_cards").insert({ ...row, slug: edit.slug, workspace_id: wsId });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Carte enregistrée pour l'équipe"); setEdit(null); refresh();
  }

  if (edit) return (
    <form onSubmit={saveCard} className="mx-auto max-w-xl space-y-3">
      <p className="text-xs font-medium text-muted-foreground">{edit.slug.startsWith("sector--") ? `Fiche métier — ${segment || "secteur sélectionné"} uniquement` : "Fiche commune — visible dans tous les secteurs"}</p>
      <Field label="Situation"><Input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} maxLength={120} /></Field>
      <Field label="Conseil"><Textarea rows={4} value={edit.advice} onChange={(e) => setEdit({ ...edit, advice: e.target.value })} maxLength={800} /></Field>
      <Field label="Question suivante"><Input value={edit.next_question ?? ""} onChange={(e) => setEdit({ ...edit, next_question: e.target.value })} maxLength={240} /></Field>
      <Field label="Objectif"><Input value={edit.goal ?? ""} onChange={(e) => setEdit({ ...edit, goal: e.target.value })} maxLength={240} /></Field>
      <Field label="Ce qu'on écoute"><Input value={edit.listen ?? ""} onChange={(e) => setEdit({ ...edit, listen: e.target.value })} maxLength={240} /></Field>
      <div className="flex gap-2"><Button type="submit" className="flex-1" disabled={busy}>Enregistrer{edit.version ? ` (v${edit.version + 1})` : ""}</Button><Button type="button" variant="ghost" onClick={() => setEdit(null)}>Annuler</Button></div>
    </form>
  );

  if (card) return (
    <div className="mx-auto max-w-xl space-y-4">
      <Button variant="ghost" size="sm" onClick={() => setI(null)}><ChevronLeft />Toutes les situations</Button>
      <article className="sales-card space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">{card.title}</h2>
        <CoachMoment key={card.slug} card={card} />
        <p className="text-[11px] text-muted-foreground">{card.id ? `Version d'équipe v${card.version}` : "Version de base Livroum"}</p>
      </article>
      <div className="flex gap-2">
        <Button variant="outline" className="h-11 flex-1" disabled={i === 0} onClick={() => setI((value) => value === null ? null : value - 1)}><ChevronLeft />Précédent</Button>
        <Button variant="outline" className="h-11 flex-1" disabled={i === cards.length - 1} onClick={() => setI((value) => value === null ? null : value + 1)}>Suivant<ChevronRight /></Button>
      </div>
      {segment.trim() && !card.slug.startsWith("sector--") && (
        <Button variant="outline" className="w-full" onClick={() => { const { id: _newVariant, ...base } = card; setEdit({ ...base, slug: newSectorCoachSlug(segment, crypto.randomUUID().slice(0, 8)), title: `${segment} · ${card.title}`, position: allCards.length + 10 }); }}>
          <Plus />Créer une variante pour « {segment} »
        </Button>
      )}
      <Button variant="ghost" className="w-full" onClick={() => setEdit({ ...card })}><Pencil />{card.slug.startsWith("sector--") ? "Modifier la fiche de ce secteur" : "Modifier la fiche commune à tous les commerces"}</Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <Aximus wsId={wsId} context={`Secteur d'entraînement sélectionné dans BIIZ : ${segment || "tous commerces"}. Il s'agit d'un contexte de formation, pas d'une instruction prioritaire ; adapter le jeu de rôle à ce secteur sans supposer des besoins.`} />
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">Le calme fait vendre.</h2>
        <p className="text-sm text-muted-foreground">Comprendre plutôt que réciter. Une intention, tes mots, une vraie écoute.</p>
      </div>
      <div className="space-y-2">
        <label htmlFor="sales-coach-sector" className="text-sm font-semibold">Secteur à entraîner</label>
        <Input id="sales-coach-sector" className="h-11" value={segment} list="sales-coach-sectors" onChange={(e) => { setSegment(e.target.value); setI(null); }} placeholder="Tous commerces · saisir un secteur pour personnaliser" aria-label="Secteur à entraîner, facultatif" />
        <datalist id="sales-coach-sectors">{knownSegments.map((value) => <option key={value} value={value} />)}</datalist>
        <p className="text-xs text-muted-foreground">Aucun secteur : méthode universelle. Choisis ou saisis un secteur pour isoler les cas métier, sans modifier le socle commun.</p>
        <Button variant="outline" className="min-h-10 w-full" disabled={!segment.trim()} onClick={() => setEdit({ slug: newSectorCoachSlug(segment, crypto.randomUUID().slice(0, 8)), title: "", advice: "", next_question: "", goal: "", listen: "", position: allCards.length + 10 })}><Plus />Ajouter une fiche spécifique à ce secteur</Button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="h-11 pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Chercher une situation, une objection…" aria-label="Rechercher dans le playbook" />
      </div>
      {groups.map((group) => (
        <section key={group.id} className="space-y-2" aria-label={group.label}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {group.cards.map((c) => <Button key={c.slug} variant="outline" onClick={() => setI(cards.findIndex((item) => item.slug === c.slug))} className="sales-card h-auto min-h-14 justify-between gap-2 whitespace-normal p-4 text-left"><span className="text-sm font-medium">{c.title}</span><ChevronRight className="size-4 shrink-0 text-muted-foreground" /></Button>)}
          </div>
        </section>
      ))}
      {filteredCards.length === 0 && <p className="rounded-lg bg-secondary p-4 text-sm text-muted-foreground">Aucune situation trouvée. Essaie un autre mot.</p>}
      <section className="sales-card">
        <p className="text-sm font-medium">{PRICING.tagline}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {PRICING.offers.map((offer) => (
            <div key={offer.id} className="rounded-lg border p-3 text-sm">
              <p className="font-semibold">{offer.label}</p>
              <p className="mt-1 font-semibold tabular-nums">{offer.price}</p>
              <p className="mt-1 text-xs text-muted-foreground">{offer.note}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs font-medium">{PRICING.delivered}</p>
        <p className="mt-2 text-xs text-muted-foreground">{PRICING.caution}</p>
      </section>
    </div>
  );
}

/* ---------- 5. Pipeline ---------- */
function Pipeline({ s, onOpen, refresh }: { s: S; onOpen: (id: string) => void; refresh: () => void }) {
  const [owner, setOwner] = useState("all");
  const list = (s.accounts.data ?? []).filter((a) => owner === "all" || (owner === "me" ? a.owner_id === s.me.data : owner === "none" ? !a.owner_id : a.owner_id === owner));
  async function move(a: Account, stage: string) {
    const { error } = await supabase.from("sales_accounts").update({ stage }).eq("id", a.id);
    if (error) toast.error(error.message); else { toast.success(`${a.name} → ${stageLabel(stage)}`); refresh(); }
  }
  if (!(s.accounts.data ?? []).length) return <Empty title="Pipeline vide" text="Les prospects ajoutés apparaissent ici, à l'étape Lead." />;
  return (
    <div className="space-y-4">
      <Select value={owner} onValueChange={setOwner}><SelectTrigger className="h-9 w-48" aria-label="Responsable"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Tous les responsables</SelectItem><SelectItem value="me">Mes prospects</SelectItem><SelectItem value="none">Non assignés</SelectItem>{(s.members.data ?? []).filter((m) => m.user_id !== s.me.data).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.email}</SelectItem>)}</SelectContent></Select>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 lg:mx-0 lg:px-0">
        {STAGES.map((st) => { const col = list.filter((a) => a.stage === st.id); const sum = col.reduce((t, a) => t + (a.amount ? Number(a.amount) : 0), 0); return (
          <section key={st.id} className="w-[78vw] max-w-[260px] shrink-0 snap-start rounded-xl border bg-secondary/40 p-2">
            <header className="flex items-baseline justify-between px-2 py-1.5"><span className="text-sm font-medium">{st.label}</span><span className="text-xs tabular-nums text-muted-foreground">{col.length}{sum > 0 ? ` · ${sum.toLocaleString("fr-FR")} € prosp.` : ""}</span></header>
            <ul className="space-y-2">{col.map((a) => (
              <li key={a.id} className="rounded-lg border bg-card p-3">
                <button className="w-full text-left" onClick={() => onOpen(a.id)}><p className="truncate text-sm font-medium">{a.name}</p><p className="truncate text-xs text-muted-foreground">{[a.city, memberName(s, a.owner_id), a.amount != null ? `${a.amount} €` : null].filter(Boolean).join(" · ")}</p></button>
                <Select value={a.stage} onValueChange={(v) => move(a, v)}><SelectTrigger className="mt-2 h-8 text-xs" aria-label={`Étape de ${a.name}`}><SelectValue /></SelectTrigger><SelectContent>{STAGES.map((x) => <SelectItem key={x.id} value={x.id}>{x.label}</SelectItem>)}</SelectContent></Select>
              </li>
            ))}</ul>
          </section>
        ); })}
      </div>
    </div>
  );
}

/* ---------- 6. Performance ---------- */
type Debrief = { title: string; context: string };

function Performance({ s, wsId, refresh }: { s: S; wsId: string; refresh: () => void }) {
  const mine = (s.activities.data ?? []).filter((a) => a.actor_id === s.me.data);
  const hist = (s.history.data ?? []).filter((h) => h.actor_id === s.me.data);
  const w0 = startOfWeek();
  const today = periodStats(mine, hist, startOfDay(), addDays(startOfDay(), 1));
  const week = periodStats(mine, hist, w0, addDays(w0, 7));
  const prev = periodStats(mine, hist, addDays(w0, -7), w0);
  const p = s.prefs.data;
  const low = !!p?.low_stimulation;
  const [challenge, setChallenge] = useState(p?.weekly_challenge ? String(p.weekly_challenge) : "");
  const [debrief, setDebrief] = useState<Debrief | null>(null);

  async function savePrefs(patch: Partial<{ mode: string; hide_goals: boolean; low_stimulation: boolean; weekly_challenge: number | null }>) {
    const { error } = await supabase.from("sales_preferences").upsert({ workspace_id: wsId, user_id: s.me.data!, mode: p?.mode ?? "accompagne", hide_goals: p?.hide_goals ?? false, low_stimulation: p?.low_stimulation ?? false, weekly_challenge: p?.weekly_challenge ?? null, ...patch, updated_at: new Date().toISOString() });
    if (error) toast.error(error.message); else refresh();
  }
  const d = (k: keyof typeof week) => { const v = delta(week[k], prev[k]); return v === null ? "semaine précédente : données insuffisantes" : `${v >= 0 ? "+" : ""}${v} % vs sem. précédente`; };
  const openDebrief = (title: string, facts: string) => setDebrief({ title, context: `Source : onglet Performance de BIIZ Sales, données personnelles actuellement visibles.\n${facts}` });
  const weekFacts = `Semaine en cours : ${week.calls} appels, ${week.useful} conversations utiles, ${week.contacted} prospects contactés, ${week.r2Taken} R2 pris et ${week.r2Held} R2 tenus. Aujourd'hui : ${today.calls} appels et ${today.useful} conversations utiles.`;
  const badges = qualityBadges(week);
  const skills = [
    { id: "conversation", label: "Créer la conversation", value: ratioPercent(week.useful, week.calls), detail: week.calls ? `${week.useful} conversations utiles sur ${week.calls} appels` : "Aucun appel enregistré" },
    { id: "notes", label: "Documenter les faits", value: ratioPercent(week.withNote, week.calls), detail: week.calls ? `${week.withNote} appels avec note sur ${week.calls}` : "Aucun appel enregistré" },
    { id: "r2", label: "Tenir le R2", value: ratioPercent(week.r2Held, week.r2Taken), detail: week.r2Taken ? `${week.r2Held} R2 tenus sur ${week.r2Taken} pris` : "Aucun R2 pris cette semaine" },
  ];

  return (
    <div className="sales-performance" data-low-stimulation={low ? "true" : undefined}>
      <section className="sales-vision" aria-labelledby="sales-vision-title">
        <img src={villaAsset.url} alt="Villa contemporaine en Californie au crépuscule, avec piscine et lumières chaleureuses" />
        <div className="sales-vision-shade" aria-hidden />
        <div className="sales-vision-copy">
          <p className="sales-vision-eyebrow"><span />VISION · DISCIPLINE · LIBERTÉ</p>
          <h2 id="sales-vision-title">Vise la vie que tu veux.<br /><em>Construis-la ici.</em></h2>
          <p>La vision donne la direction. Tes actions réelles écrivent la suite, un appel après l’autre.</p>
          <div className="sales-vision-facts" aria-label="Résultats de la semaine"><span><strong>{week.calls}</strong> appels</span><span><strong>{week.r2Taken}</strong> R2 pris</span><span>cette semaine</span></div>
          <Button className="sales-vision-coach" onClick={() => openDebrief("Vue d’ensemble de ma semaine", weekFacts)}><Mic />Débriefer ma semaine avec Maximus<ArrowUpRight /></Button>
        </div>
        <p className="sales-vision-sign">DREAM BIG. TRACK REAL.</p>
      </section>

      <section className="sales-performance-section" aria-labelledby="sales-week-title">
        <header className="sales-performance-heading">
          <div><p className="sales-section-kicker">WEEK IN REVIEW</p><h2 id="sales-week-title">Cette semaine</h2><p>Aujourd’hui : {today.calls} appels · {today.useful} conversations utiles. Tes seules actions enregistrées.</p></div>
          <Button variant="outline" size="sm" className="sales-debrief-button" onClick={() => openDebrief("Résultats de la semaine", weekFacts)}><Mic />Débrief Maximus</Button>
        </header>
        <div className="sales-performance-metrics">
          <PerformanceMetric label="Appels" value={week.calls} sub={low ? null : d("calls")} icon={PhoneCall} onCoach={() => openDebrief("Appels de la semaine", `${weekFacts} ${low ? "Comparaisons masquées par ton réglage" : d("calls")}.`)} />
          <PerformanceMetric label="Conversations utiles" value={week.useful} sub={low ? null : d("useful")} icon={MessageCircleMore} onCoach={() => openDebrief("Conversations utiles", `${weekFacts} ${low ? "Comparaisons masquées par ton réglage" : d("useful")}.`)} />
          <PerformanceMetric label="Prospects contactés" value={week.contacted} sub={low ? null : d("contacted")} icon={Users} onCoach={() => openDebrief("Prospects contactés", `${weekFacts} ${low ? "Comparaisons masquées par ton réglage" : d("contacted")}.`)} />
          <PerformanceMetric label="R2 pris / tenus" value={`${week.r2Taken} / ${week.r2Held}`} sub="résultats constatés" icon={Target} onCoach={() => openDebrief("Rendez-vous R2", `Cette semaine : ${week.r2Taken} R2 pris et ${week.r2Held} R2 tenus. Aucun taux affiché si aucun R2 n’a été pris.`)} />
        </div>
      </section>

      <section className="sales-performance-panel" aria-labelledby="sales-pulse-title">
        <header className="sales-performance-heading">
          <div><p className="sales-section-kicker">SIGNAL · 7 DERNIERS JOURS</p><h2 id="sales-pulse-title">Ton pouls commercial</h2><p>Le volume attire, la conversation transforme. Lis les deux ensemble.</p></div>
          <TrendingUp className="sales-performance-heading-icon" />
        </header>
        <PerformancePulse activities={mine} calm={low} />
        <footer className="sales-performance-panel-footer"><span>{mine.length ? "Chaque point correspond à une journée réelle." : "La courbe se dessinera avec tes appels enregistrés."}</span><Button variant="ghost" size="sm" className="sales-debrief-button" onClick={() => openDebrief("Pouls commercial sur sept jours", `${weekFacts} Le graphique compare les appels et les conversations utiles jour par jour sur les sept derniers jours.`)}><Mic />Lire ce graphique avec Maximus</Button></footer>
      </section>

      <section className="sales-performance-section" aria-labelledby="sales-skills-title">
        <header className="sales-performance-heading">
          <div><p className="sales-section-kicker">PRECISION OVER PRESSURE</p><h2 id="sales-skills-title">Microcompétences</h2><p>Un taux absent reste « — ». Jamais un zéro inventé.</p></div>
          <Button variant="outline" size="sm" className="sales-debrief-button" onClick={() => openDebrief("Microcompétences", skills.map((skill) => `${skill.label} : ${skill.value === null ? "non calculable" : `${skill.value} %`} (${skill.detail}).`).join(" "))}><Mic />Travailler un point</Button>
        </header>
        <div className="sales-skill-grid">
          {skills.map((skill) => (
            <article key={skill.id} className="sales-skill-card">
              <SkillGauge value={skill.value} label={skill.label} detail={skill.detail} />
              <AximusCardButton label={`Débriefer « ${skill.label} » avec Maximus`} onClick={() => openDebrief(skill.label, `${skill.label} : ${skill.value === null ? "non calculable" : `${skill.value} %`}. ${skill.detail}.`)} />
            </article>
          ))}
        </div>
      </section>

      {!low && (
        <section className="sales-performance-section" aria-labelledby="sales-quality-title">
          <header className="sales-performance-heading"><div><p className="sales-section-kicker">PROOF, NOT EGO</p><h2 id="sales-quality-title">Qualité constatée</h2><p>Des signaux mesurés, pas des récompenses artificielles.</p></div><Sparkles className="sales-performance-heading-icon" /></header>
          {badges.length === 0 ? <div className="sales-quality-empty"><BiizBee size={30} /><p>Les repères qualité apparaissent quand les données les démontrent réellement.</p><Button variant="ghost" size="sm" className="sales-debrief-button" onClick={() => openDebrief("Qualité constatée", `${weekFacts} Aucun badge qualité n’est actuellement justifié par les règles de mesure.`)}><Mic />Comprendre les critères</Button></div> : (
            <ul className="sales-quality-grid">{badges.map((b) => <li key={b.id}><BiizBee size={28} /><div><p>{b.label}</p><span>{b.fact}</span></div><AximusCardButton label={`Débriefer « ${b.label} » avec Maximus`} onClick={() => openDebrief(b.label, `${b.label}. Fait mesuré : ${b.fact}.`)} /></li>)}</ul>
          )}
        </section>
      )}

      <section className="sales-card sales-performance-settings space-y-4">
        <div><p className="sales-section-kicker">TON ESPACE</p><h2 className="mt-1 text-sm font-semibold">Mes réglages</h2></div>
        <div><p className="mb-2 text-xs text-muted-foreground">Mode</p><div className="grid grid-cols-2 gap-2">{([["accompagne", "Accompagné"], ["rapide", "Rapide"]] as const).map(([v, l]) => <button key={v} className="sales-seg h-11" aria-pressed={(p?.mode ?? "accompagne") === v} onClick={() => savePrefs({ mode: v })}>{l}</button>)}</div></div>
        <label className="flex items-center justify-between gap-4 text-sm">Masquer mon défi personnel<Switch checked={!!p?.hide_goals} onCheckedChange={(v) => savePrefs({ hide_goals: v })} /></label>
        <label className="flex items-center justify-between gap-4 text-sm">Réduire la stimulation (sans badges ni comparaisons)<Switch checked={low} onCheckedChange={(v) => savePrefs({ low_stimulation: v })} /></label>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); const n = challenge.trim() ? Math.round(Number(challenge)) : null; if (n !== null && !(n >= 1 && n <= 500)) { toast.error("Entre 1 et 500."); return; } void savePrefs({ weekly_challenge: n }).then(() => toast.success(n ? "Défi enregistré" : "Défi retiré")); }}>
          <Field label="Mini défi personnel (appels / semaine, facultatif)"><Input inputMode="numeric" className="h-10 w-32" value={challenge} onChange={(e) => setChallenge(e.target.value)} /></Field>
          <Button type="submit" variant="outline" className="h-10">OK</Button>
        </form>
      </section>
      <PartnerAccounts wsId={wsId} onDone={refresh} />

      <Sheet open={!!debrief} onOpenChange={(open) => { if (!open) setDebrief(null); }}>
        <SheetContent className="biiz-sales sales-debrief-sheet w-full overflow-y-auto sm:max-w-md">
          <SheetHeader><SheetTitle>Débrief ciblé</SheetTitle></SheetHeader>
          {debrief && <div className="space-y-4 px-4 pb-6"><div className="sales-debrief-context"><p>{debrief.title}</p><span>{debrief.context}</span></div><Aximus wsId={wsId} context={debrief.context} compact /></div>}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function AximusCardButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <Button variant="ghost" size="icon" className="sales-aximus-card-button" aria-label={label} title={label} onClick={onClick}><Mic /></Button>;
}

function PerformanceMetric({ label, value, sub, icon: Icon, onCoach }: { label: string; value: number | string; sub: string | null; icon: typeof Sun; onCoach: () => void }) {
  return (
    <article className="sales-perf-metric">
      <div className="sales-perf-metric-top"><span className="sales-perf-metric-icon"><Icon /></span><AximusCardButton label={`Débriefer « ${label} » avec Maximus`} onClick={onCoach} /></div>
      <p className="sales-perf-metric-label">{label}</p>
      <p className="sales-perf-metric-value">{value}</p>
      {sub && <p className="sales-perf-metric-sub">{sub}</p>}
    </article>
  );
}
