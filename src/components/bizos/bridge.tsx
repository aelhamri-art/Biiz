import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Clock3,
  Flag,
  Flame,
  Plus,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import { localDate, weekBounds } from "@/lib/os";
import {
  formatMinutes,
  goalTrajectory,
  headline,
  instruments,
  missionWhy,
  nextMoves,
  signals,
  winStreak,
  winsByDay,
  winsOn,
  type Signal,
  type Snapshot,
} from "@/lib/bizos";
import { Dot, KIND, PriorityTag, Ring, TRAJECTORY } from "./primitives";
import { personName } from "./panels";

type Props = {
  s: Snapshot;
  onOpenMission: (id: string) => void;
  onSignal: (sig: Signal) => void;
  onTriage: () => void;
  onNewGoal: () => void;
  onNewMission: () => void;
  onGoal: (id: string) => void;
};

const longDate = () =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Paris",
  }).format(new Date());

export function Bridge({
  s,
  onOpenMission,
  onSignal,
  onTriage,
  onNewGoal,
  onNewMission,
  onGoal,
}: Props) {
  const today = localDate();
  const week = weekBounds(today);
  const [capacity, setCapacity] = useState(180);
  const ins = useMemo(() => instruments(s, today, week.start), [s, today, week.start]);
  const moves = useMemo(() => nextMoves(s, today, capacity), [s, today, capacity]);
  const sigs = useMemo(() => signals(s, today), [s, today]);
  const series = useMemo(() => winsByDay(s.wins, today, 182), [s.wins, today]);
  const trajectories = useMemo(
    () => s.goals.map((g) => goalTrajectory(g, s.projects, s.tasks, today)),
    [s, today],
  );
  const streak = winStreak(series);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* ── Pulse ─────────────────────────────────────────────── */}
      <section className="bz-panel bz-rise relative overflow-hidden p-6 sm:p-8 lg:col-span-8">
        <div aria-hidden className="bz-scan absolute inset-x-0 top-0 h-px opacity-60" />
        <div className="bz-eyebrow flex items-center gap-2">
          <Dot color="var(--bz-signal)" pulse />
          {s.org.name} · {longDate()}
        </div>
        <h1 className="mt-4 max-w-3xl text-[clamp(30px,4.6vw,56px)] font-semibold leading-[1.02] tracking-[-0.045em]">
          {headline(ins, s.owner)}
        </h1>
        <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
          {(s.owner
            ? [
                { n: ins.decisions, label: "Décisions en attente", color: "var(--bz-iris)" },
                { n: ins.frictions, label: "Blocages", color: "var(--bz-coral)" },
                { n: ins.overdue, label: "Retards", color: "var(--bz-amber)" },
                { n: ins.weekWins, label: "Victoires cette semaine", color: "var(--bz-signal)" },
              ]
            : [
                { n: ins.awaitingMe, label: "En validation", color: "var(--bz-iris)" },
                { n: ins.frictions, label: "Blocages", color: "var(--bz-coral)" },
                { n: ins.overdue, label: "Retards", color: "var(--bz-amber)" },
                { n: ins.weekWins, label: "Victoires cette semaine", color: "var(--bz-signal)" },
              ]
          ).map((x) => (
            <div key={x.label} className="border-l border-[var(--bz-line)] pl-4">
              <div
                className="bz-num text-[40px] font-medium leading-none"
                style={{ color: x.n ? x.color : "var(--bz-faint)" }}
              >
                {x.n}
              </div>
              <div className="mt-2 text-xs text-[var(--bz-mute)]">{x.label}</div>
            </div>
          ))}
        </div>
      </section>

      <DailyWin s={s} today={today} moves={moves} streak={streak} onOpen={onOpenMission} />

      {/* ── Next moves ────────────────────────────────────────── */}
      <section className="bz-rise lg:col-span-8" style={{ animationDelay: ".06s" }}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Flame size={18} className="text-[var(--bz-amber)]" />
            Tes trois coups du jour
          </h2>
          <label className="flex items-center gap-2 text-xs text-[var(--bz-mute)]">
            <Clock3 size={14} />
            J'ai
            <select
              aria-label="Temps disponible"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
              className="bz-num rounded-full border border-[var(--bz-line-hi)] bg-transparent px-3 py-1.5 text-[var(--bz-ink)]"
            >
              {[30, 60, 90, 120, 180, 240, 360, 480].map((n) => (
                <option key={n} value={n} className="bg-[#0c0e12]">
                  {formatMinutes(n)}
                </option>
              ))}
            </select>
            devant moi
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {moves.map((m, i) => {
            const why = missionWhy(m, s.projects, s.goals);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenMission(m.id)}
                className="bz-panel bz-hover group flex min-h-[190px] flex-col p-5 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="bz-num text-[28px] font-light text-[var(--bz-faint)] transition group-hover:text-[var(--bz-signal)]">
                    0{i + 1}
                  </span>
                  <PriorityTag p={m.priority} />
                </div>
                <h3 className="mt-3 text-[17px] font-semibold leading-snug tracking-tight">
                  {m.title}
                </h3>
                {(why.goal || why.project) && (
                  <p className="mt-2 line-clamp-1 text-xs text-[var(--bz-mute)]">
                    <Target size={11} className="mr-1 inline text-[var(--bz-signal)]" />
                    {why.goal?.title ?? why.project?.title}
                  </p>
                )}
                <div className="mt-auto flex items-center justify-between pt-4 text-xs text-[var(--bz-mute)]">
                  <span className="bz-num">
                    {formatMinutes(m.effort_minutes ?? 60)}
                    {m.due_on
                      ? " · " +
                        (m.due_on < today
                          ? "en retard"
                          : m.due_on === today
                            ? "aujourd'hui"
                            : new Date(m.due_on + "T12:00:00").toLocaleDateString("fr-FR", {
                                day: "numeric",
                                month: "short",
                              }))
                      : ""}
                  </span>
                  <ArrowUpRight
                    size={17}
                    className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white"
                  />
                </div>
              </button>
            );
          })}
          {!moves.length && (
            <div className="bz-panel p-6 md:col-span-3">
              <p className="font-semibold">Aucun coup exécutable dans ce créneau.</p>
              <p className="mt-1 text-sm text-[var(--bz-mute)]">
                Augmente le temps disponible, lève un blocage{s.owner ? " ou crée une mission" : ""}
                .
              </p>
              {s.owner && (
                <button type="button" className="bz-btn bz-btn-primary mt-4" onClick={onNewMission}>
                  <Plus size={15} />
                  Nouvelle mission
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Signals ───────────────────────────────────────────── */}
      <section
        className="bz-panel bz-rise flex max-h-[520px] flex-col p-5 lg:col-span-4 lg:row-span-2"
        style={{ animationDelay: ".1s" }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Ce qui mérite ton attention</h2>
          <span className="bz-num text-sm text-[var(--bz-mute)]">{sigs.length}</span>
        </div>
        <ul className="-mx-2 flex-1 space-y-1 overflow-y-auto">
          {sigs.map((sig) => (
            <li key={sig.id}>
              <button
                type="button"
                onClick={() => (sig.kind === "triage" ? onTriage() : onSignal(sig))}
                className="group flex w-full gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-white/[.04]"
              >
                <span className="mt-1 flex w-1 shrink-0 flex-col gap-0.5">
                  {[3, 2, 1].map((l) => (
                    <span
                      key={l}
                      className="h-1.5 rounded-full"
                      style={{
                        background:
                          sig.severity >= l ? KIND[sig.kind].color : "rgba(255,255,255,.07)",
                      }}
                    />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[.12em]"
                    style={{ color: KIND[sig.kind].color }}
                  >
                    {KIND[sig.kind].label}
                  </span>
                  <span className="mt-0.5 block text-sm font-medium leading-snug">{sig.title}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-[var(--bz-mute)]">
                    {sig.why}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!sigs.length && (
            <li className="grid place-items-center py-14 text-center">
              <Check className="mb-2 text-[var(--bz-signal)]" />
              <p className="text-sm font-medium">Aucun signal.</p>
              <p className="text-xs text-[var(--bz-mute)]">
                Rien ne bloque, rien n'attend ta décision.
              </p>
            </li>
          )}
        </ul>
        <p className="mt-3 border-t border-[var(--bz-line)] pt-3 text-[11px] leading-snug text-[var(--bz-faint)]">
          Calculé à partir de tes missions, objectifs et captures. Règles explicites, sans IA.
        </p>
      </section>

      {/* ── Trajectories ─────────────────────────────────────── */}
      {s.owner && (
        <section
          className="bz-panel bz-rise p-5 sm:p-6 lg:col-span-8"
          style={{ animationDelay: ".14s" }}
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Flag size={17} className="text-[var(--bz-signal)]" />
              Trajectoires
            </h2>
            <button
              type="button"
              className="bz-btn bz-btn-ghost !py-1.5 !text-xs"
              onClick={onNewGoal}
            >
              <Plus size={13} />
              Objectif
            </button>
          </div>
          {trajectories.length ? (
            <ul className="space-y-5">
              {trajectories.map((tr) => (
                <li key={tr.goal.id}>
                  <button
                    type="button"
                    className="block w-full text-left"
                    onClick={() => onGoal(tr.goal.id)}
                  >
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="text-[15px] font-medium">
                        {tr.goal.title}{" "}
                        <span className="text-xs text-[var(--bz-mute)]">· {tr.goal.metric}</span>
                      </span>
                      <span
                        className="flex items-center gap-2 text-xs"
                        style={{ color: TRAJECTORY[tr.state].color }}
                      >
                        <Dot color={TRAJECTORY[tr.state].color} />
                        {TRAJECTORY[tr.state].label}
                        <span className="bz-num text-[var(--bz-mute)]">
                          {tr.validated}/{tr.missions}
                        </span>
                      </span>
                    </div>
                    <div className="bz-track">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{
                          width: Math.max(tr.completion * 100, tr.missions ? 1.5 : 0) + "%",
                          background: TRAJECTORY[tr.state].color,
                          boxShadow: `0 0 16px ${TRAJECTORY[tr.state].color}`,
                        }}
                      />
                      {tr.elapsed !== null && (
                        <span
                          title="Temps écoulé"
                          className="absolute -top-1.5 h-[20px] w-[2px] rounded bg-white/70"
                          style={{ left: `calc(${tr.elapsed * 100}% - 1px)` }}
                        />
                      )}
                    </div>
                    <div className="bz-num mt-1.5 flex justify-between text-[10.5px] text-[var(--bz-faint)]">
                      <span>{Math.round(tr.completion * 100)} % validé</span>
                      <span>
                        {tr.goal.due_on
                          ? (tr.elapsed !== null
                              ? Math.round(tr.elapsed * 100) + " % du temps · "
                              : "") +
                            new Date(tr.goal.due_on + "T12:00:00").toLocaleDateString("fr-FR", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })
                          : "sans échéance"}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="py-6 text-center">
              <p className="font-medium">Aucune ambition chiffrée.</p>
              <p className="mt-1 text-sm text-[var(--bz-mute)]">
                Un objectif mesurable donne une direction à chaque mission.
              </p>
              <button type="button" className="bz-btn bz-btn-primary mt-4" onClick={onNewGoal}>
                <Target size={15} />
                Fixer le premier objectif
              </button>
            </div>
          )}
          {trajectories.length > 0 && (
            <p className="mt-5 text-[11px] text-[var(--bz-faint)]">
              Barre : missions validées des projets rattachés. Trait blanc : temps écoulé depuis la
              création de l'objectif.
            </p>
          )}
        </section>
      )}

      {/* ── Accomplished ─────────────────────────────────────── */}
      <section
        className={"bz-panel bz-rise p-5 sm:p-6 " + (s.owner ? "lg:col-span-12" : "lg:col-span-8")}
        style={{ animationDelay: ".18s" }}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Trophy size={17} className="text-[var(--bz-signal)]" />
              Réellement accompli
            </h2>
            <p className="mt-1 text-xs text-[var(--bz-mute)]">
              Missions validées avec preuve · 6 derniers mois
            </p>
          </div>
          <div className="flex gap-6">
            <div>
              <div className="bz-num text-2xl">{streak}</div>
              <div className="text-[11px] text-[var(--bz-mute)]">jours d'affilée</div>
            </div>
            <div>
              <div className="bz-num text-2xl">{series.reduce((n, d) => n + d.count, 0)}</div>
              <div className="text-[11px] text-[var(--bz-mute)]">victoires</div>
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-6 xl:grid-cols-[auto_1fr]">
          <Heatmap series={series} />
          <RecentWins s={s} />
        </div>
      </section>
    </div>
  );
}

function Heatmap({ series }: { series: { day: string; count: number }[] }) {
  const max = Math.max(1, ...series.map((d) => d.count));
  const first = new Date((series[0]?.day ?? "2026-01-01") + "T12:00:00Z").getUTCDay();
  const pad = (first + 6) % 7;
  const cells = [...Array(pad).fill(null), ...series];
  const weeks: ((typeof series)[number] | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const scroller = useRef<HTMLDivElement>(null);
  // Small screens show the most recent weeks first.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  return (
    <div
      ref={scroller}
      className="overflow-x-auto pb-1"
      role="img"
      aria-label={`Victoires par jour sur ${series.length} jours`}
    >
      <div className="flex gap-[5px]">
        {weeks.map((w, i) => (
          <div key={i} className="flex flex-col gap-[5px]">
            {Array.from({ length: 7 }, (_, j) => {
              const d = w[j];
              if (!d) return <span key={j} className="size-[15px]" />;
              const a = d.count / max;
              return (
                <span
                  key={j}
                  title={`${new Date(d.day + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} · ${d.count} victoire${d.count > 1 ? "s" : ""}`}
                  className="size-[15px] rounded-[4px]"
                  style={{
                    background: d.count
                      ? `color-mix(in oklab, var(--bz-signal) ${Math.round(25 + a * 75)}%, transparent)`
                      : "rgba(255,255,255,.045)",
                    boxShadow: d.count && a > 0.7 ? "0 0 10px rgba(79,240,180,.4)" : undefined,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function RecentWins({ s }: { s: Snapshot }) {
  const recent = [...s.wins]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((w) => ({ w, t: s.tasks.find((t) => t.id === w.task_id && t.status === "done") }))
    .filter((x) => x.t)
    .slice(0, 6);
  if (!recent.length)
    return (
      <p className="self-center text-sm text-[var(--bz-mute)]">
        Ta première mission validée apparaîtra ici.
      </p>
    );
  return (
    <ul className="grid content-start gap-x-6 gap-y-3 border-t border-[var(--bz-line)] pt-4 sm:grid-cols-2 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
      {recent.map(({ w, t }) => (
        <li key={w.task_id + w.at} className="flex items-start gap-2 text-sm">
          <Check size={14} className="mt-0.5 shrink-0 text-[var(--bz-signal)]" />
          <span className="min-w-0">
            <span className="line-clamp-1">{t!.title}</span>
            <span className="text-[11px] text-[var(--bz-faint)]">
              {personName(s, t!.assignee_id)} ·{" "}
              {new Date(w.at).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ─── Daily win: each day should end with one concrete result ─────────────────
function DailyWin({
  s,
  today,
  moves,
  streak,
  onOpen,
}: {
  s: Snapshot;
  today: string;
  moves: ReturnType<typeof nextMoves>;
  streak: number;
  onOpen: (id: string) => void;
}) {
  const key = `bizos:win:${s.org.id}:${s.userId}:${today}`;
  const [target, setTarget] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem(key);
      setTarget(v);
      setPicking(!v);
    } catch {
      setPicking(true);
    }
  }, [key]);
  const choose = (id: string) => {
    setTarget(id);
    setPicking(false);
    try {
      localStorage.setItem(key, id);
    } catch {
      /* storage unavailable */
    }
  };
  const achieved = winsOn(s, today);
  const goal = s.tasks.find((t) => t.id === target);
  const targetDone = goal?.status === "done";
  const candidates = s.tasks
    .filter((t) => t.status !== "done" && (t.assignee_id === s.userId || s.owner))
    .sort(
      (a, b) =>
        (moves.some((m) => m.id === b.id) ? 1 : 0) - (moves.some((m) => m.id === a.id) ? 1 : 0),
    )
    .slice(0, 4);
  const won = achieved.length > 0;

  return (
    <section
      className={"bz-panel bz-rise flex flex-col p-6 lg:col-span-4 " + (won ? "bz-glow" : "")}
      style={{ animationDelay: ".03s" }}
    >
      <div className="bz-eyebrow flex items-center justify-between">
        <span>Victoire du jour</span>
        {streak > 0 && <span className="text-[var(--bz-signal)]">{streak} j de suite</span>}
      </div>
      <div className="mt-5 flex items-center gap-5">
        <Ring
          value={
            won
              ? 1
              : goal?.status === "submitted"
                ? 0.75
                : goal?.status === "doing"
                  ? 0.4
                  : goal
                    ? 0.1
                    : 0
          }
          size={104}
          stroke={6}
        >
          {won ? (
            <Trophy className="text-[var(--bz-signal)]" size={30} />
          ) : (
            <span className="bz-num text-2xl text-[var(--bz-mute)]">{goal ? "→" : "?"}</span>
          )}
        </Ring>
        <div className="min-w-0 flex-1">
          {won ? (
            <>
              <p className="text-[15px] font-semibold leading-snug">{achieved[0]?.title}</p>
              <p className="mt-1 text-xs text-[var(--bz-signal)]">
                Validée aujourd'hui
                {achieved.length > 1
                  ? ` · +${achieved.length - 1} autre${achieved.length > 2 ? "s" : ""}`
                  : ""}
              </p>
            </>
          ) : goal && !targetDone ? (
            <>
              <p className="text-[15px] font-semibold leading-snug">{goal.title}</p>
              <p className="mt-1 text-xs text-[var(--bz-mute)]">
                La journée est gagnée quand elle est validée.
              </p>
              <button
                type="button"
                className="mt-3 text-xs text-[var(--bz-ink)] underline underline-offset-4"
                onClick={() => onOpen(goal.id)}
              >
                Y aller
              </button>
            </>
          ) : (
            <>
              <p className="text-[15px] font-semibold leading-snug">
                Quel résultat fera de cette journée une victoire ?
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--bz-mute)]">
                <Sparkles size={12} />
                {candidates.length ? "Choisis ta cible ci-dessous." : "Aucune mission ouverte."}
              </p>
            </>
          )}
        </div>
      </div>
      {!won && (picking || !goal) && (
        <ul className="mt-4 space-y-1 border-t border-[var(--bz-line)] pt-3">
          {candidates.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => choose(c.id)}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/[.04]"
              >
                <PriorityTag p={c.priority} />
                <span className="line-clamp-1 flex-1">{c.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!picking && goal && !won && (
        <button
          type="button"
          className="mt-4 self-start text-[11px] text-[var(--bz-faint)] hover:text-[var(--bz-mute)]"
          onClick={() => setPicking(true)}
        >
          Changer de cible
        </button>
      )}
      <p className="mt-auto pt-4 text-[10.5px] text-[var(--bz-faint)]">
        Cible mémorisée sur cet appareil.
      </p>
    </section>
  );
}
