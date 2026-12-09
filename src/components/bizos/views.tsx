import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Download,
  ExternalLink,
  FolderKanban,
  Plus,
  Printer,
  Search,
} from "lucide-react";
import { localDate, sopSteps, type Mission, type MissionStatus } from "@/lib/os";
import {
  crew,
  formatMinutes,
  goalTrajectory,
  isOverdue,
  orgPulse,
  type Org,
  type Snapshot,
} from "@/lib/bizos";
import {
  Dot,
  Drawer,
  Initials,
  PriorityTag,
  STATUS_COLOR,
  STATUS_LABEL,
  TRAJECTORY,
} from "./primitives";
import { personName } from "./panels";
import { downloadSop, openSop, printSop } from "./sop-document";

// ─── Flow: every open mission, by state ──────────────────────────────────────
const COLUMNS: MissionStatus[] = ["todo", "doing", "blocked", "submitted"];
export function Flow({ s, onOpen }: { s: Snapshot; onOpen: (id: string) => void }) {
  const today = localDate();
  const [who, setWho] = useState<string>("all");
  const [q, setQ] = useState("");
  const people = useMemo(() => Array.from(new Set(s.tasks.map((t) => t.assignee_id))), [s.tasks]);
  const visible = s.tasks.filter(
    (t) =>
      (who === "all" || t.assignee_id === who) &&
      (!q || t.title.toLowerCase().includes(q.toLowerCase())),
  );
  const done = visible
    .filter((t) => t.status === "done")
    .sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at))
    .slice(0, 8);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bz-faint)]"
          />
          <input
            aria-label="Filtrer les missions"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrer"
            className="bz-field !w-52 !rounded-full !py-2 !pl-9 !text-sm"
          />
        </label>
        {s.owner && people.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {["all", ...people].map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={who === p}
                onClick={() => setWho(p)}
                className={
                  "rounded-full px-3 py-1.5 text-xs transition " +
                  (who === p ? "bg-white text-black" : "text-[var(--bz-mute)] hover:bg-white/5")
                }
              >
                {p === "all" ? "Tout le monde" : personName(s, p)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = visible.filter((t) => t.status === col);
          return (
            <section key={col} className="bz-panel flex min-h-[260px] flex-col p-3">
              <header className="flex items-center justify-between px-2 pb-3 pt-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Dot color={STATUS_COLOR[col]} />
                  {STATUS_LABEL[col]}
                </span>
                <span className="bz-num text-xs text-[var(--bz-mute)]">{items.length}</span>
              </header>
              <ul className="space-y-2">
                {items.map((t) => (
                  <li key={t.id}>
                    <MissionTile s={s} m={t} late={isOverdue(t, today)} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
              {!items.length && (
                <p className="px-2 py-6 text-center text-xs text-[var(--bz-faint)]">—</p>
              )}
            </section>
          );
        })}
      </div>
      {done.length > 0 && (
        <section className="bz-panel p-4">
          <h3 className="mb-2 px-1 text-sm font-medium">Validées récemment</h3>
          <ul className="grid gap-1 sm:grid-cols-2">
            {done.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onOpen(t.id)}
                  className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm text-[var(--bz-mute)] hover:bg-white/[.03] hover:text-white"
                >
                  <Dot color="var(--bz-signal)" />
                  <span className="line-clamp-1">{t.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function MissionTile({
  s,
  m,
  late,
  onOpen,
}: {
  s: Snapshot;
  m: Mission;
  late: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(m.id)}
      className="w-full rounded-2xl border border-[var(--bz-line)] bg-black/20 p-3 text-left transition hover:border-[var(--bz-line-hi)] hover:bg-white/[.03]"
    >
      <div className="flex items-center justify-between gap-2">
        <PriorityTag p={m.priority} />
        {m.due_on && (
          <span
            className="bz-num text-[10.5px]"
            style={{ color: late ? "var(--bz-coral)" : "var(--bz-faint)" }}
          >
            {new Date(m.due_on + "T12:00:00").toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "short",
            })}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm font-medium leading-snug">{m.title}</p>
      {m.status === "blocked" && m.blocker && (
        <p className="mt-1 line-clamp-2 text-xs text-[var(--bz-coral)]">{m.blocker}</p>
      )}
      <div className="mt-3 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] text-[var(--bz-mute)]">
          <Initials name={personName(s, m.assignee_id)} size={18} />
          {personName(s, m.assignee_id)}
        </span>
        <span className="bz-num text-[10.5px] text-[var(--bz-faint)]">
          {formatMinutes(m.effort_minutes ?? 60)}
        </span>
      </div>
    </button>
  );
}

// ─── Crew: who carries what ──────────────────────────────────────────────────
export function Crew({ s, onOpen }: { s: Snapshot; onOpen: (id: string) => void }) {
  const today = localDate();
  const lanes = crew(s, today);
  const max = Math.max(480, ...lanes.map((l) => l.openMinutes));
  return (
    <div className="space-y-3">
      {lanes.map((l) => (
        <section key={l.userId} className="bz-panel grid gap-4 p-5 md:grid-cols-[220px_1fr]">
          <div className="flex items-start gap-3">
            <Initials
              name={l.name}
              size={40}
              tone={l.blocked ? "var(--bz-coral)" : l.doing ? "var(--bz-sky)" : "var(--bz-line-hi)"}
            />
            <div className="min-w-0">
              <p className="font-semibold">{l.name}</p>
              <p className="text-xs text-[var(--bz-mute)]">{l.pole}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {l.blocked > 0 && (
                  <span className="bz-chip !text-[var(--bz-coral)]">
                    {l.blocked} bloquée{l.blocked > 1 ? "s" : ""}
                  </span>
                )}
                {l.overdue > 0 && (
                  <span className="bz-chip !text-[var(--bz-amber)]">{l.overdue} en retard</span>
                )}
                {l.awaiting > 0 && (
                  <span className="bz-chip !text-[var(--bz-iris)]">{l.awaiting} à valider</span>
                )}
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-[var(--bz-mute)]">
                {l.doing ? (
                  <>
                    En cours :{" "}
                    <button
                      type="button"
                      className="text-[var(--bz-ink)] hover:underline"
                      onClick={() => onOpen(l.doing!.id)}
                    >
                      {l.doing.title}
                    </button>
                  </>
                ) : (
                  "Rien en cours"
                )}
              </span>
              <span className="bz-num text-[var(--bz-mute)]">
                {formatMinutes(l.openMinutes)} ouvertes
              </span>
            </div>
            <div className="bz-track mt-2">
              <div
                className="h-full rounded-full"
                style={{
                  width: (100 * l.openMinutes) / max + "%",
                  background: l.openMinutes > 960 ? "var(--bz-amber)" : "var(--bz-sky)",
                }}
              />
            </div>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {l.open.slice(0, 10).map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(t.id)}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--bz-line)] px-2.5 py-1 text-xs text-[var(--bz-mute)] transition hover:border-[var(--bz-line-hi)] hover:text-white"
                  >
                    <Dot color={STATUS_COLOR[t.status]} />
                    <span className="max-w-56 truncate">{t.title}</span>
                  </button>
                </li>
              ))}
              {l.open.length > 10 && (
                <li className="px-2 py-1 text-xs text-[var(--bz-faint)]">+{l.open.length - 10}</li>
              )}
            </ul>
          </div>
        </section>
      ))}
      <p className="px-1 text-xs text-[var(--bz-faint)]">
        Inviter ou retirer un collaborateur se fait depuis la console complète (règles d'accès
        inchangées).
      </p>
    </div>
  );
}

// ─── Procedures library: open, download, print blank templates ───────────────
export function Procedures({ s }: { s: Snapshot }) {
  const [open, setOpen] = useState<string | null>(null);
  const sop = s.sops.find((x) => x.id === open);
  const usage = (id: string) => s.tasks.filter((t) => t.sop_id === id);
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {s.sops.map((x) => {
          const n = sopSteps(x.steps).length,
            used = usage(x.id);
          return (
            <article key={x.id} className="bz-panel bz-hover flex flex-col p-5">
              <button type="button" className="text-left" onClick={() => setOpen(x.id)}>
                <div className="flex items-center justify-between">
                  <span className="bz-eyebrow">{x.pole}</span>
                  <span className="bz-num text-xs text-[var(--bz-faint)]">v{x.version}</span>
                </div>
                <h3 className="mt-3 text-lg font-semibold leading-snug tracking-tight">
                  {x.title}
                </h3>
                <div className="mt-4 flex gap-1">
                  {Array.from({ length: Math.min(n, 14) }, (_, i) => (
                    <span key={i} className="h-1 flex-1 rounded-full bg-white/15" />
                  ))}
                </div>
                <p className="mt-2 text-xs text-[var(--bz-mute)]">
                  {n} étapes · utilisée par {used.length} mission{used.length > 1 ? "s" : ""}
                </p>
              </button>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--bz-line)] pt-4">
                <button
                  type="button"
                  className="bz-btn bz-btn-ghost !px-3 !py-1.5 !text-xs"
                  onClick={() => openSop(x, s.org.name)}
                >
                  <ExternalLink size={13} />
                  Ouvrir
                </button>
                <button
                  type="button"
                  className="bz-btn bz-btn-ghost !px-3 !py-1.5 !text-xs"
                  onClick={() => downloadSop(x, s.org.name)}
                >
                  <Download size={13} />
                  Télécharger
                </button>
                <button
                  type="button"
                  className="bz-btn bz-btn-ghost !px-3 !py-1.5 !text-xs"
                  onClick={() => printSop(x, s.org.name)}
                >
                  <Printer size={13} />
                  Imprimer
                </button>
              </div>
            </article>
          );
        })}
        {!s.sops.length && (
          <div className="bz-panel p-8 text-center sm:col-span-2 xl:col-span-3">
            <BookOpen className="mx-auto mb-3 text-[var(--bz-mute)]" />
            <p className="font-medium">Aucune procédure publiée.</p>
            <p className="mt-1 text-sm text-[var(--bz-mute)]">
              {s.owner
                ? "Publie-les depuis la console complète : elles deviennent ici des modèles vierges imprimables."
                : "La direction n'a pas encore partagé de procédure avec ton pôle."}
            </p>
          </div>
        )}
      </div>
      <p className="mt-4 px-1 text-xs text-[var(--bz-faint)]">
        Chaque procédure génère un modèle vierge (cases à cocher, champs projet, preuve,
        signatures). « Imprimer » permet aussi d'enregistrer en PDF.
      </p>
      <Drawer
        open={!!sop}
        onOpenChange={(o) => {
          if (!o) setOpen(null);
        }}
        eyebrow={sop ? `${sop.pole} · v${sop.version}` : null}
        title={sop?.title ?? ""}
      >
        {sop && (
          <div className="space-y-5">
            <ol className="space-y-3">
              {sopSteps(sop.steps).map((st, i) => (
                <li key={i} className="flex gap-3">
                  <span className="bz-num mt-0.5 text-xs text-[var(--bz-faint)]">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-[15px] leading-relaxed">{st}</span>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2 border-t border-[var(--bz-line)] pt-5">
              <button
                type="button"
                className="bz-btn bz-btn-primary"
                onClick={() => printSop(sop, s.org.name)}
              >
                <Printer size={15} />
                Imprimer le modèle vierge
              </button>
              <button
                type="button"
                className="bz-btn bz-btn-ghost"
                onClick={() => downloadSop(sop, s.org.name)}
              >
                <Download size={15} />
                Télécharger
              </button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

// ─── Goal drawer: ambition → projects → missions ─────────────────────────────
export function GoalPanel({
  s,
  goalId,
  onClose,
  onOpenMission,
  onAddProject,
  onAddMission,
}: {
  s: Snapshot;
  goalId: string | null;
  onClose: () => void;
  onOpenMission: (id: string) => void;
  onAddProject: (goalId: string) => void;
  onAddMission: (projectId: string) => void;
}) {
  const goal = s.goals.find((g) => g.id === goalId);
  const tr = goal ? goalTrajectory(goal, s.projects, s.tasks, localDate()) : null;
  return (
    <Drawer
      open={!!goal}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      eyebrow={
        tr ? (
          <span style={{ color: TRAJECTORY[tr.state].color }}>
            Objectif · {TRAJECTORY[tr.state].label}
          </span>
        ) : null
      }
      title={goal?.title ?? ""}
      wide
    >
      {goal && tr && (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <div className="bz-eyebrow">Mesure</div>
              <p className="mt-1 text-sm">{goal.metric}</p>
            </div>
            <div>
              <div className="bz-eyebrow">Avancement</div>
              <p className="bz-num mt-1 text-2xl">{Math.round(tr.completion * 100)} %</p>
            </div>
            <div>
              <div className="bz-eyebrow">Temps écoulé</div>
              <p className="bz-num mt-1 text-2xl">
                {tr.elapsed === null ? "—" : Math.round(tr.elapsed * 100) + " %"}
              </p>
            </div>
          </div>
          {tr.projects.map((p) => {
            const ms = s.tasks.filter((t) => t.project_id === p.id);
            const v = ms.filter((t) => t.status === "done").length;
            return (
              <section key={p.id} className="rounded-2xl border border-[var(--bz-line)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 font-semibold">
                      <FolderKanban size={15} className="text-[var(--bz-sky)]" />
                      {p.title}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--bz-mute)]">{p.outcome}</p>
                  </div>
                  <span className="bz-num text-sm text-[var(--bz-mute)]">
                    {v}/{ms.length}
                  </span>
                </div>
                <ul className="mt-3 space-y-1">
                  {ms.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => onOpenMission(t.id)}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-white/[.04]"
                      >
                        <Dot color={STATUS_COLOR[t.status]} />
                        <span className="flex-1">{t.title}</span>
                        <span className="text-[11px] text-[var(--bz-faint)]">
                          {STATUS_LABEL[t.status]}
                        </span>
                        <ArrowUpRight size={13} className="text-[var(--bz-faint)]" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="mt-2 text-xs text-[var(--bz-mute)] hover:text-white"
                  onClick={() => onAddMission(p.id)}
                >
                  + Mission dans ce projet
                </button>
              </section>
            );
          })}
          <button
            type="button"
            className="bz-btn bz-btn-ghost"
            onClick={() => onAddProject(goal.id)}
          >
            <Plus size={15} />
            Projet pour cet objectif
          </button>
          <p className="text-xs text-[var(--bz-faint)]">
            Replanifier l'échéance ou l'indicateur (avec motif tracé) reste disponible dans la
            console complète.
          </p>
        </div>
      )}
    </Drawer>
  );
}

// ─── Portfolio: several businesses at a glance ───────────────────────────────
export function Portfolio({
  orgs,
  tasks,
  userId,
  onEnter,
}: {
  orgs: Org[];
  tasks: Mission[];
  userId: string;
  onEnter: (id: string) => void;
}) {
  const today = localDate();
  return (
    <div>
      <h1 className="mb-1 text-3xl font-semibold tracking-tight">Portefeuille</h1>
      <p className="mb-6 text-sm text-[var(--bz-mute)]">
        Toutes tes activités, d'un regard. Entre dans l'une pour piloter.
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {orgs.map((o) => {
          const p = orgPulse(
            tasks.filter((t) => t.org_id === o.id),
            today,
          );
          const pct = p.total ? p.validated / p.total : 0;
          const tension = p.blocked + p.overdue + p.awaiting;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onEnter(o.id)}
              className="bz-panel bz-hover group p-6 text-left"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="bz-eyebrow">
                    {o.owner_id === userId ? "Direction" : "Équipe"}
                  </span>
                  <h2 className="mt-2 text-xl font-semibold tracking-tight">{o.name}</h2>
                </div>
                <Dot
                  color={
                    tension
                      ? p.blocked || p.overdue
                        ? "var(--bz-coral)"
                        : "var(--bz-iris)"
                      : "var(--bz-signal)"
                  }
                  pulse={!!tension}
                />
              </div>
              <div className="mt-6 grid grid-cols-4 gap-2 text-center">
                {[
                  { n: p.open, l: "ouvertes", c: "var(--bz-ink)" },
                  { n: p.awaiting, l: "à valider", c: "var(--bz-iris)" },
                  { n: p.blocked, l: "bloquées", c: "var(--bz-coral)" },
                  { n: p.overdue, l: "retards", c: "var(--bz-amber)" },
                ].map((x) => (
                  <div key={x.l}>
                    <div
                      className="bz-num text-2xl"
                      style={{ color: x.n ? x.c : "var(--bz-faint)" }}
                    >
                      {x.n}
                    </div>
                    <div className="text-[10.5px] text-[var(--bz-mute)]">{x.l}</div>
                  </div>
                ))}
              </div>
              <div className="bz-track mt-6">
                <div
                  className="h-full rounded-full bg-[var(--bz-signal)]"
                  style={{ width: pct * 100 + "%" }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-[var(--bz-mute)]">
                <span className="bz-num">
                  {p.validated}/{p.total} validées
                </span>
                <span className="flex items-center gap-1 group-hover:text-white">
                  Piloter
                  <ArrowUpRight size={13} />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
