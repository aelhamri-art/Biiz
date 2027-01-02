import { useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileText,
  Gavel,
  Archive,
  Printer,
  RotateCcw,
  Play,
  Send,
  Target,
  FolderKanban,
  Lock,
} from "lucide-react";
import {
  canTransition,
  localDate,
  sopSteps,
  POLES,
  type Mission,
  type MissionStatus,
  type Priority,
} from "@/lib/os";
import { daysBetween, formatMinutes, missionWhy, type InboxItem, type Snapshot } from "@/lib/bizos";
import type { MissionInput, TriageAction } from "./backend";
import {
  Drawer,
  ErrorLine,
  Label,
  PriorityTag,
  STATUS_COLOR,
  STATUS_LABEL,
  errorText,
  Initials,
} from "./primitives";
import { printSop } from "./sop-document";
import { ProjectProfileFields, readProjectProfile } from "./project-profile";
import type { ProjectProfile } from "@/lib/bizos";

export function personName(s: Snapshot, id: string) {
  if (id === s.userId) return "Moi";
  return s.members.find((m) => m.user_id === id)?.display_name || "Membre " + id.slice(0, 4);
}

// ─── Mission execution ────────────────────────────────────────────────────────
const STAGES: MissionStatus[] = ["todo", "doing", "submitted", "done"];

export function MissionPanel({
  s,
  mission,
  onClose,
  onTransition,
}: {
  s: Snapshot;
  mission: Mission | undefined;
  onClose: () => void;
  onTransition: (
    m: Mission,
    to: MissionStatus,
    evidence: string,
    blocker: string,
    steps: number[],
  ) => Promise<void>;
}) {
  return (
    <Drawer
      open={!!mission}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      eyebrow={mission ? <>Mission · {mission.pole}</> : null}
      title={mission?.title ?? ""}
    >
      {mission && (
        <MissionBody
          key={mission.id + mission.status}
          s={s}
          m={mission}
          onTransition={onTransition}
        />
      )}
    </Drawer>
  );
}

function MissionBody({
  s,
  m,
  onTransition,
}: {
  s: Snapshot;
  m: Mission;
  onTransition: (
    m: Mission,
    to: MissionStatus,
    evidence: string,
    blocker: string,
    steps: number[],
  ) => Promise<void>;
}) {
  const [evidence, setEvidence] = useState(m.evidence);
  const [blocker, setBlocker] = useState(m.blocker);
  const [checked, setChecked] = useState<number[]>(m.checked_steps ?? []);
  const [showBlock, setShowBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = localDate();
  const sop = m.execution_sop_snapshot ?? s.sops.find((x) => x.id === m.sop_id);
  const steps = sop ? sopSteps(sop.steps) : [];
  const why = missionWhy(m, s.projects, s.goals);
  const active = m.status === "todo" || m.status === "doing" || m.status === "blocked";
  const ready = m.run_control_state!=="paused" && (!m.depends_on || m.dependency_ready === true);
  const prereq = m.depends_on ? s.tasks.find((t) => t.id === m.depends_on) : undefined;
  const stepsOk = checked.length === steps.length;
  const late =
    m.due_on && m.status !== "done" && m.due_on < today ? daysBetween(m.due_on, today) : 0;

  async function go(to: MissionStatus) {
    setBusy(true);
    setError("");
    const reset = to === "todo" && m.status !== "todo";
    const keep = to === "done" || to === m.status;
    try {
      await onTransition(
        m,
        to,
        reset ? "" : keep ? m.evidence : evidence,
        reset ? "" : keep ? m.blocker : blocker,
        reset ? [] : checked,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const can = (to: MissionStatus) =>
    !busy &&
    canTransition(m.status, to, s.owner, evidence, blocker) &&
    (!(to === "doing" || to === "submitted" || to === "done") || ready) &&
    (to !== "submitted" || stepsOk);
  const stageIndex = m.status === "blocked" ? 1 : STAGES.indexOf(m.status);

  return (
    <div className="space-y-6">
      {/* Why chain: every mission knows what it serves */}
      {(why.goal || why.project) && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {why.goal && (
            <span className="bz-chip !text-[var(--bz-ink)]">
              <Target size={12} className="text-[var(--bz-signal)]" />
              {why.goal.title}
            </span>
          )}
          {why.goal && why.project && <ArrowRight size={13} className="text-[var(--bz-faint)]" />}
          {why.project && (
            <span className="bz-chip !text-[var(--bz-ink)]">
              <FolderKanban size={12} className="text-[var(--bz-sky)]" />
              {why.project.title}
            </span>
          )}
        </div>
      )}

      {m.run_control_state==="paused"&&<p role="alert" className="text-sm text-amber-300">Exécution suspendue par la direction. Les transitions et la checklist sont bloquées.</p>}
      {/* Stage rail */}
      <div>
        <div className="flex items-center gap-1.5">
          {STAGES.map((st, i) => (
            <div
              key={st}
              className="h-1 flex-1 rounded-full transition-colors"
              style={{
                background:
                  i <= stageIndex
                    ? m.status === "blocked" && i === 1
                      ? "var(--bz-coral)"
                      : STATUS_COLOR[STAGES[Math.min(stageIndex, 3)] ?? "todo"]
                    : "rgba(255,255,255,.08)",
              }}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-[var(--bz-mute)]">
          {STAGES.map((st) => (
            <span key={st} style={{ color: st === m.status ? STATUS_COLOR[st] : undefined }}>
              {STATUS_LABEL[st]}
            </span>
          ))}
        </div>
        {m.status === "blocked" && (
          <p className="mt-3 flex items-start gap-2 rounded-2xl border border-[var(--bz-coral)]/30 bg-[var(--bz-coral)]/8 p-3 text-sm">
            <CircleAlert size={16} className="mt-0.5 shrink-0 text-[var(--bz-coral)]" />
            <span>
              <b className="font-semibold">Bloquée</b> — {m.blocker}
            </span>
          </p>
        )}
      </div>

      <section className="rounded-2xl border border-[var(--bz-line)] bg-white/[.02] p-4">
        <div className="bz-eyebrow mb-2">Résultat attendu</div>
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.expected || "—"}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="bz-chip">
            <PriorityTag p={m.priority} />
          </span>
          <span className="bz-chip">{formatMinutes(m.effort_minutes ?? 60)}</span>
          {m.due_on && (
            <span
              className="bz-chip"
              style={
                late ? { color: "var(--bz-coral)", borderColor: "rgba(255,107,91,.35)" } : undefined
              }
            >
              {late
                ? `En retard de ${late} j`
                : "Échéance " +
                  new Date(m.due_on + "T12:00:00").toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "short",
                  })}
            </span>
          )}
          <span className="bz-chip">
            <Initials name={personName(s, m.assignee_id)} size={16} />
            {personName(s, m.assignee_id)}
          </span>
          {prereq && (
            <span className="bz-chip" style={!ready ? { color: "var(--bz-amber)" } : undefined}>
              {ready ? <Check size={12} /> : <Lock size={12} />}Prérequis : {prereq.title}
            </span>
          )}
          {m.depends_on && !prereq && !ready && (
            <span className="bz-chip text-[var(--bz-amber)]">
              <Lock size={12} />
              Prérequis non validé
            </span>
          )}
        </div>
      </section>

      {sop && (
        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="bz-eyebrow flex items-center gap-2">
              <FileText size={13} />
              Procédure · {sop.title} · v{sop.version}
            </div>
            <button
              type="button"
              className="text-xs text-[var(--bz-mute)] underline-offset-4 hover:text-white hover:underline"
              onClick={() => printSop(sop, s.org.name)}
            >
              <Printer size={12} className="mr-1 inline" />
              Modèle vierge
            </button>
          </div>
          <div className="bz-track mb-3">
            <div
              className="h-full rounded-full bg-[var(--bz-signal)] transition-all"
              style={{ width: steps.length ? (100 * checked.length) / steps.length + "%" : 0 }}
            />
          </div>
          <ol className="space-y-1.5">
            {steps.map((st, i) => {
              const on = checked.includes(i + 1);
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={!active || busy}
                    aria-pressed={on}
                    onClick={() =>
                      setChecked((old) =>
                        on ? old.filter((n) => n !== i + 1) : [...old, i + 1].sort((a, b) => a - b),
                      )
                    }
                    className="flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left text-sm transition hover:bg-white/[.03] disabled:cursor-default"
                  >
                    <span
                      className={
                        "mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-md border transition " +
                        (on
                          ? "border-[var(--bz-signal)] bg-[var(--bz-signal)] text-black"
                          : "border-[var(--bz-line-hi)]")
                      }
                    >
                      {on && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span
                      className={
                        on ? "text-[var(--bz-mute)] line-through decoration-[var(--bz-faint)]" : ""
                      }
                    >
                      {st}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {active && JSON.stringify(checked) !== JSON.stringify(m.checked_steps ?? []) && (
            <button
              type="button"
              className="bz-btn bz-btn-ghost mt-2 !py-1.5 !text-xs"
              disabled={busy}
              onClick={() => void go(m.status)}
            >
              Enregistrer la progression
            </button>
          )}
        </section>
      )}

      {m.status === "submitted" || m.status === "done" ? (
        <section className="space-y-4">
          <div className="rounded-2xl border border-[var(--bz-iris)]/30 bg-[var(--bz-iris)]/[.06] p-4">
            <div className="bz-eyebrow mb-2" style={{ color: "var(--bz-iris)" }}>
              Preuve fournie
            </div>
            <p className="whitespace-pre-wrap text-sm">{m.evidence}</p>
          </div>
          {s.owner && (
            <div className="flex flex-wrap gap-2">
              {m.status === "submitted" && (
                <button
                  type="button"
                  className="bz-btn bz-btn-signal"
                  disabled={!can("done")}
                  onClick={() => void go("done")}
                >
                  <Check size={16} />
                  Valider le résultat
                </button>
              )}
              <button
                type="button"
                className="bz-btn bz-btn-ghost"
                disabled={!can("todo")}
                onClick={() => void go("todo")}
              >
                <RotateCcw size={15} />
                Rouvrir
              </button>
            </div>
          )}
          {!s.owner && m.status === "submitted" && (
            <p className="text-sm text-[var(--bz-mute)]">
              En attente de validation par la direction.
            </p>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          {(m.status === "todo" || m.status === "blocked") && (
            <button
              type="button"
              className="bz-btn bz-btn-primary"
              disabled={!can("doing")}
              onClick={() => void go("doing")}
            >
              <Play size={15} />
              {m.status === "blocked" ? "Reprendre" : "Commencer"}
            </button>
          )}
          <Label text="Preuve de réalisation">
            <textarea
              className="bz-field min-h-24"
              value={evidence}
              maxLength={10000}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="Lien, chiffre, compte rendu : ce qui prouve que le résultat est atteint."
            />
          </Label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="bz-btn bz-btn-signal"
              disabled={!can("submitted")}
              onClick={() => void go("submitted")}
            >
              <Send size={15} />
              Soumettre à validation
            </button>
            {!stepsOk && steps.length > 0 && (
              <span className="text-xs text-[var(--bz-mute)]">
                {steps.length - checked.length} étape{steps.length - checked.length > 1 ? "s" : ""}{" "}
                de procédure à cocher
              </span>
            )}
            {!ready && (
              <span className="text-xs text-[var(--bz-amber)]">Prérequis à valider d'abord</span>
            )}
          </div>
          {m.status !== "blocked" &&
            (showBlock ? (
              <div className="space-y-2 rounded-2xl border border-[var(--bz-coral)]/25 p-3">
                <Label text="Ce qui manque pour avancer">
                  <input
                    className="bz-field"
                    autoFocus
                    value={blocker}
                    maxLength={5000}
                    onChange={(e) => setBlocker(e.target.value)}
                    placeholder="Ex. : devis signé non reçu"
                  />
                </Label>
                <button
                  type="button"
                  className="bz-btn bz-btn-ghost !text-[var(--bz-coral)]"
                  disabled={!can("blocked")}
                  onClick={() => void go("blocked")}
                >
                  <CircleAlert size={15} />
                  Signaler le blocage
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="text-sm text-[var(--bz-mute)] hover:text-[var(--bz-coral)]"
                onClick={() => setShowBlock(true)}
              >
                Je suis bloqué →
              </button>
            ))}
        </section>
      )}
      <ErrorLine error={error} />
    </div>
  );
}

// ─── Mission form (progressive) ───────────────────────────────────────────────
export function MissionForm({
  s,
  initialTitle = "",
  submitLabel = "Créer la mission",
  onSubmit,
  defaultProject,
}: {
  s: Snapshot;
  initialTitle?: string | undefined;
  submitLabel?: string;
  defaultProject?: string | undefined;
  onSubmit: (input: MissionInput) => Promise<void>;
}) {
  const [more, setMore] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "").trim();
    setBusy(true);
    setError("");
    try {
      await onSubmit({
        title: v("title"),
        expected: v("expected"),
        assignee_id: v("assignee") || s.userId,
        priority: (v("priority") || "P1") as Priority,
        due_on: v("due") || null,
        pole: v("pole") || POLES[0],
        effort_minutes: Number(v("effort") || 60),
        project_id: v("project") || null,
        sop_id: v("sop") || null,
      });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  const people = [
    { user_id: s.userId, display_name: "Moi", pole: "" },
    ...s.members.filter((m) => m.user_id !== s.userId),
  ];
  return (
    <form onSubmit={submit} className="space-y-4">
      <Label text="Mission">
        <input
          name="title"
          className="bz-field"
          required
          maxLength={200}
          defaultValue={initialTitle.slice(0, 200)}
          autoFocus
          placeholder="Verbe d'action + objet : « Signer le contrat Arpège »"
        />
      </Label>
      <Label text="Résultat attendu (ce qui prouvera que c'est fait)">
        <textarea
          name="expected"
          className="bz-field min-h-20"
          required
          maxLength={2000}
          placeholder="Ex. : contrat signé reçu et archivé"
        />
      </Label>
      <div className="grid grid-cols-3 gap-3">
        <Label text="Qui">
          <select name="assignee" className="bz-field">
            {people.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.display_name || p.user_id.slice(0, 8)}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Priorité">
          <select name="priority" className="bz-field" defaultValue="P1">
            <option value="P0">P0 · vital</option>
            <option value="P1">P1 · important</option>
            <option value="P2">P2 · utile</option>
          </select>
        </Label>
        <Label text="Pour le">
          <input type="date" name="due" className="bz-field" />
        </Label>
      </div>
      {more ? (
        <div className="grid grid-cols-2 gap-3">
          <Label text="Pôle">
            <select name="pole" className="bz-field">
              {POLES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Label>
          <Label text="Effort (min)">
            <input
              type="number"
              name="effort"
              min={1}
              max={1440}
              defaultValue={60}
              className="bz-field"
            />
          </Label>
          <Label text="Projet">
            <select name="project" className="bz-field" defaultValue={defaultProject ?? ""}>
              <option value="">Aucun</option>
              {s.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </Label>
          <Label text="Procédure">
            <select name="sop" className="bz-field">
              <option value="">Aucune</option>
              {s.sops.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} · v{p.version}
                </option>
              ))}
            </select>
          </Label>
        </div>
      ) : (
        <button
          type="button"
          className="block text-sm text-[var(--bz-mute)] hover:text-white"
          onClick={() => setMore(true)}
        >
          + Projet, procédure, pôle, effort
        </button>
      )}
      {!more && defaultProject && <input type="hidden" name="project" value={defaultProject} />}
      <ErrorLine error={error} />
      <button className="bz-btn bz-btn-primary" disabled={busy}>
        {busy ? "Enregistrement…" : submitLabel}
      </button>
    </form>
  );
}

export function GoalForm({
  initialTitle = "",
  onSubmit,
}: {
  initialTitle?: string | undefined;
  onSubmit: (title: string, metric: string, due: string | null) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          await onSubmit(
            String(f.get("title")).trim(),
            String(f.get("metric")).trim(),
            String(f.get("due") || "") || null,
          );
        } catch (err) {
          setError(errorText(err));
          setBusy(false);
        }
      }}
    >
      <Label text="Ambition">
        <input
          name="title"
          className="bz-field"
          required
          maxLength={200}
          defaultValue={initialTitle.slice(0, 200)}
          autoFocus
          placeholder="Ex. : Signer 6 clients récurrents"
        />
      </Label>
      <Label text="Résultat mesurable">
        <input
          name="metric"
          className="bz-field"
          required
          maxLength={300}
          placeholder="Ex. : 6 contrats signés"
        />
      </Label>
      <Label text="Échéance">
        <input name="due" type="date" className="bz-field" />
      </Label>
      <p className="text-xs text-[var(--bz-mute)]">
        La trajectoire se calcule ensuite sur les missions validées des projets rattachés.
      </p>
      <ErrorLine error={error} />
      <button className="bz-btn bz-btn-primary" disabled={busy}>
        Fixer l'objectif
      </button>
    </form>
  );
}

export function ProjectForm({
  s,
  onSubmit,
  goalId,
}: {
  s: Snapshot;
  goalId?: string | undefined;
  onSubmit: (
    title: string,
    outcome: string,
    goal: string | null,
    due: string | null,
    profile?: ProjectProfile,
  ) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          await onSubmit(
            String(f.get("title")).trim(),
            String(f.get("outcome")).trim(),
            String(f.get("goal") || "") || null,
            String(f.get("due") || "") || null,
            readProjectProfile(f),
          );
        } catch (err) {
          setError(errorText(err));
          setBusy(false);
        }
      }}
    >
      <Label text="Projet">
        <input name="title" className="bz-field" required maxLength={200} autoFocus />
      </Label>
      <Label text="Livrable / critère de clôture">
        <textarea name="outcome" className="bz-field" required maxLength={1000} />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Sert l'objectif">
          <select name="goal" className="bz-field" defaultValue={goalId ?? ""}>
            <option value="">Aucun</option>
            {s.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Échéance">
          <input name="due" type="date" className="bz-field" />
        </Label>
      </div>
      <ProjectProfileFields />
      <ErrorLine error={error} />
      <button className="bz-btn bz-btn-primary" disabled={busy}>
        Créer le projet
      </button>
    </form>
  );
}

export function DecisionForm({
  initialTitle = "",
  onSubmit,
}: {
  initialTitle?: string | undefined;
  onSubmit: (title: string, rationale: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          await onSubmit(String(f.get("title")).trim(), String(f.get("rationale")).trim());
        } catch (err) {
          setError(errorText(err));
          setBusy(false);
        }
      }}
    >
      <Label text="Décision">
        <input
          name="title"
          className="bz-field"
          required
          maxLength={200}
          defaultValue={initialTitle.slice(0, 200)}
          autoFocus
        />
      </Label>
      <Label text="Pourquoi · conséquences · prochaine action">
        <textarea name="rationale" className="bz-field min-h-24" required maxLength={10000} />
      </Label>
      <ErrorLine error={error} />
      <button className="bz-btn bz-btn-primary" disabled={busy}>
        <Gavel size={15} />
        Acter la décision
      </button>
    </form>
  );
}

// ─── Triage: every capture becomes a mission, a decision, or is filed ────────
export function TriagePanel({
  s,
  open,
  onOpenChange,
  onTriage,
}: {
  s: Snapshot;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onTriage: (item: InboxItem, action: TriageAction) => Promise<void>;
}) {
  const pending = s.inbox.filter((i) => !i.processed);
  const [active, setActive] = useState<string | null>(null);
  const [mode, setMode] = useState<"mission" | "decision" | null>(null);
  const [error, setError] = useState("");
  const item = pending.find((i) => i.id === active) ?? pending[0];
  async function act(a: TriageAction) {
    if (!item) return;
    setError("");
    try {
      await onTriage(item, a);
      setMode(null);
      setActive(null);
    } catch (e) {
      setError(errorText(e));
      throw e;
    }
  }
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      eyebrow={`${pending.length} en attente`}
      title="Transformer les captures"
      wide
    >
      {!pending.length ? (
        <div className="grid place-items-center py-20 text-center">
          <Check className="mb-3 text-[var(--bz-signal)]" />
          <p className="font-semibold">Tête vide.</p>
          <p className="mt-1 text-sm text-[var(--bz-mute)]">
            Tout ce que tu as capturé a une destination.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[220px_1fr]">
          <ul className="space-y-1">
            {pending.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => {
                    setActive(i.id);
                    setMode(null);
                  }}
                  className={
                    "w-full rounded-xl px-3 py-2.5 text-left text-sm transition " +
                    (item?.id === i.id
                      ? "bg-white/[.06] text-white"
                      : "text-[var(--bz-mute)] hover:bg-white/[.03]")
                  }
                >
                  <span className="line-clamp-2">{i.body}</span>
                  <span className="bz-num mt-1 block text-[10.5px] text-[var(--bz-faint)]">
                    {new Date(i.created_at).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {item && (
            <div className="space-y-5">
              <blockquote className="rounded-2xl border border-[var(--bz-line)] bg-white/[.02] p-4 text-[15px] leading-relaxed">
                {item.body}
              </blockquote>
              {!s.owner ? (
                <p className="text-sm text-[var(--bz-mute)]">
                  Seule la direction transforme les captures. La tienne est bien enregistrée.
                </p>
              ) : !mode ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  <TriageChoice
                    icon={<Target size={18} />}
                    title="Mission"
                    hint="Quelqu'un doit la réaliser"
                    color="var(--bz-signal)"
                    onClick={() => setMode("mission")}
                  />
                  <TriageChoice
                    icon={<Gavel size={18} />}
                    title="Décision"
                    hint="Je tranche et j'acte"
                    color="var(--bz-iris)"
                    onClick={() => setMode("decision")}
                  />
                  <TriageChoice
                    icon={<Archive size={18} />}
                    title="Classer"
                    hint="Plus d'actualité"
                    color="var(--bz-mute)"
                    onClick={() => void act({ type: "archive" }).catch(() => undefined)}
                  />
                </div>
              ) : mode === "mission" ? (
                <MissionForm
                  key={item.id}
                  s={s}
                  initialTitle={item.body}
                  submitLabel="Créer la mission et classer"
                  onSubmit={(input) => act({ type: "mission", input })}
                />
              ) : (
                <DecisionForm
                  key={item.id}
                  initialTitle={item.body}
                  onSubmit={(title, rationale) => act({ type: "decision", title, rationale })}
                />
              )}
              {mode && (
                <button
                  type="button"
                  className="text-sm text-[var(--bz-mute)] hover:text-white"
                  onClick={() => setMode(null)}
                >
                  ← Autre destination
                </button>
              )}
              <ErrorLine error={error} />
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

function TriageChoice({
  icon,
  title,
  hint,
  color,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  color: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="bz-panel bz-hover p-4 text-left">
      <span style={{ color }}>{icon}</span>
      <span className="mt-3 block font-semibold">{title}</span>
      <span className="mt-0.5 block text-xs text-[var(--bz-mute)]">{hint}</span>
    </button>
  );
}
