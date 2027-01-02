// BizOS — pure "control tower" rules. No I/O, no randomness: every signal is
// derived from rows that exist (os_* tables) so the UI never invents a number.
import { rankMissions, type Mission } from "@/lib/os";

export type Org = { id: string; name: string; owner_id: string };
export type Goal = {
  id: string;
  org_id: string;
  title: string;
  metric: string;
  due_on: string | null;
  created_at: string;
};
export const PROJECT_KINDS = ["unclassified","growth","studio","hybrid","internal"] as const;
export const PROJECT_STATES = ["unreviewed","active","paused","archived"] as const;
export type ProjectKind = typeof PROJECT_KINDS[number];
export type ProjectState = typeof PROJECT_STATES[number];
export const PROJECT_FIELDS = [["contract_ref","Référence du contrat"],["services","Prestations"],["commitments","Engagements et livrables"],["objectives","Objectifs et indicateurs"],["budget","Budget et devise"],["channels","Canaux"],["tools","Outils / dépôts / hébergements"],["sources","Sources déclarées (IDs, URLs)"],["responsible","Responsables"],["permissions","Autorisations métier"],["strategy","Stratégie / brief"]] as const;
export type ProjectConfig = Partial<Record<typeof PROJECT_FIELDS[number][0], string>>;
export type ProjectProfile = { project_kind: ProjectKind; project_state: ProjectState; client_label: string; project_config: ProjectConfig };
export const PROJECT_KIND_LABEL: Record<ProjectKind,string> = {unclassified:"À qualifier",growth:"Growth",studio:"Studio",hybrid:"Growth + Studio",internal:"Interne"};
export const PROJECT_STATE_LABEL: Record<ProjectState,string> = {unreviewed:"À vérifier",active:"Actif",paused:"En pause",archived:"Archivé"};
export function projectProfile(p: Partial<ProjectProfile>): ProjectProfile {
 return {project_kind:p.project_kind??"unclassified",project_state:p.project_state??"unreviewed",client_label:p.client_label??"",project_config:p.project_config??{}};
}
export function projectPlaybooks(kind:ProjectKind): string[] {
 return kind==="growth"?["PB-02"]:kind==="studio"?["PB-01"]:kind==="hybrid"?["PB-03"]:[];
}
export function projectInDomain(p:Partial<ProjectProfile>,domain:"bridge"|"growth"|"studio"):boolean {
 const v=projectProfile(p); if(domain==="bridge")return true;
 return v.project_kind===domain||v.project_kind==="hybrid";
}

export type Project = Partial<ProjectProfile> & {
  id: string;
  org_id: string;
  title: string;
  outcome: string;
  goal_id: string | null;
  due_on: string | null;
  created_at: string;
  profile_revision?: number;
  configured_at?: string | null;
};
export type Sop = {
  id: string;
  org_id: string;
  title: string;
  pole: string;
  steps: string;
  version: number;
  created_at: string;
};
export type Member = { user_id: string; org_id: string; pole: string; display_name: string };
export type InboxItem = {
  id: string;
  org_id: string;
  body: string;
  created_at: string;
  processed: boolean;
};
export type Decision = {
  id: string;
  org_id: string;
  title: string;
  rationale: string;
  created_at: string;
};
/** A mission validated ("done") at a given instant. From os_audit (owner) or os_tasks.updated_at (executor). */
export type Win = { task_id: string; at: string };
export type BizTask = Mission & { updated_at?: string };

export type Snapshot = {
  org: Org;
  owner: boolean;
  userId: string;
  goals: Goal[];
  projects: Project[];
  tasks: BizTask[];
  sops: Sop[];
  inbox: InboxItem[];
  members: Member[];
  decisions: Decision[];
  wins: Win[];
};

const DAY = 86_400_000;
const toTime = (d: string) => new Date(d.length === 10 ? d + "T12:00:00Z" : d).getTime();
export const daysBetween = (from: string, to: string) =>
  Math.round((toTime(to) - toTime(from)) / DAY);
export const parisDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
export const effort = (m: Pick<Mission, "effort_minutes">) => m.effort_minutes ?? 60;
export const isOpen = (m: Pick<Mission, "status">) => m.status !== "done";
export const isOverdue = (m: Pick<Mission, "status" | "due_on">, today: string) =>
  isOpen(m) && !!m.due_on && m.due_on < today;

// ─── Trajectories: is each goal ahead of or behind its own clock? ──────────────
export type TrajectoryState =
  "done" | "on_track" | "behind" | "overdue" | "unplanned" | "no_deadline";
export type Trajectory = {
  goal: Goal;
  missions: number;
  validated: number;
  /** 0..1 share of validated missions linked through projects. */
  completion: number;
  /** 0..1 share of the time elapsed between goal creation and deadline, null without deadline. */
  elapsed: number | null;
  state: TrajectoryState;
  projects: Project[];
};

export function goalTrajectory(
  goal: Goal,
  projects: Project[],
  tasks: Mission[],
  today: string,
): Trajectory {
  const linked = projects.filter((p) => p.goal_id === goal.id);
  const ids = new Set(linked.map((p) => p.id));
  const missions = tasks.filter((t) => t.project_id && ids.has(t.project_id));
  const validated = missions.filter((t) => t.status === "done").length;
  const completion = missions.length ? validated / missions.length : 0;
  let elapsed: number | null = null;
  if (goal.due_on) {
    const start = parisDay(goal.created_at);
    const span = Math.max(1, daysBetween(start, goal.due_on));
    elapsed = Math.min(1, Math.max(0, daysBetween(start, today) / span));
  }
  let state: TrajectoryState;
  if (!missions.length) state = "unplanned";
  else if (validated === missions.length) state = "done";
  else if (!goal.due_on) state = "no_deadline";
  else if (goal.due_on < today) state = "overdue";
  else state = completion + 0.15 < (elapsed ?? 0) ? "behind" : "on_track";
  return {
    goal,
    missions: missions.length,
    validated,
    completion,
    elapsed,
    state,
    projects: linked,
  };
}

// ─── Signals: the attention queue. Each one says why it exists and what to do. ─
export type SignalKind = "decision" | "friction" | "risk" | "triage";
export type Signal = {
  id: string;
  kind: SignalKind;
  /** 3 = act today, 2 = this week, 1 = keep an eye. */
  severity: 1 | 2 | 3;
  title: string;
  why: string;
  target: { type: "mission" | "goal" | "inbox" | "project"; id: string };
};

export function signals(s: Snapshot, today: string): Signal[] {
  const out: Signal[] = [];
  const title = (id: string | null | undefined) => s.tasks.find((t) => t.id === id)?.title;
  for (const t of s.tasks) {
    if (t.status === "submitted" && s.owner) {
      out.push({
        id: "v:" + t.id,
        kind: "decision",
        severity: 3,
        title: t.title,
        why: "Preuve soumise : valide-la ou rouvre. Sans ton verdict, le résultat ne compte pas.",
        target: { type: "mission", id: t.id },
      });
    } else if (t.status === "blocked") {
      out.push({
        id: "b:" + t.id,
        kind: "friction",
        severity: t.priority === "P0" ? 3 : 2,
        title: t.title,
        why: t.blocker ? "« " + t.blocker.slice(0, 140) + " »" : "Blocage signalé sans motif.",
        target: { type: "mission", id: t.id },
      });
    } else if (isOverdue(t, today)) {
      const late = daysBetween(t.due_on!, today);
      out.push({
        id: "o:" + t.id,
        kind: "risk",
        severity: t.priority === "P0" || late > 7 ? 3 : 2,
        title: t.title,
        why: `Échéance dépassée de ${late} jour${late > 1 ? "s" : ""}.`,
        target: { type: "mission", id: t.id },
      });
    } else if (
      t.depends_on &&
      t.status === "todo" &&
      t.dependency_ready === false &&
      t.due_on &&
      daysBetween(today, t.due_on) <= 3
    ) {
      out.push({
        id: "d:" + t.id,
        kind: "risk",
        severity: 2,
        title: t.title,
        why: `Dépend de « ${title(t.depends_on) ?? "une mission non visible"} » et l'échéance approche.`,
        target: { type: "mission", id: t.id },
      });
    }
  }
  if (s.owner) {
    for (const g of s.goals) {
      const tr = goalTrajectory(g, s.projects, s.tasks, today);
      if (tr.state === "unplanned")
        out.push({
          id: "u:" + g.id,
          kind: "risk",
          severity: 2,
          title: g.title,
          why: "Objectif sans aucune mission : une ambition sans action reste une intention.",
          target: { type: "goal", id: g.id },
        });
      if (tr.state === "behind")
        out.push({
          id: "g:" + g.id,
          kind: "risk",
          severity: 2,
          title: g.title,
          why: `Décroche : ${Math.round(tr.completion * 100)} % validé pour ${Math.round((tr.elapsed ?? 0) * 100)} % du temps écoulé.`,
          target: { type: "goal", id: g.id },
        });
      if (tr.state === "overdue")
        out.push({
          id: "g:" + g.id,
          kind: "risk",
          severity: 3,
          title: g.title,
          why: `Hors délai : échéance ${g.due_on} dépassée, ${tr.validated}/${tr.missions} missions validées.`,
          target: { type: "goal", id: g.id },
        });
    }
    for (const p of s.projects) {
      const ms = s.tasks.filter((t) => t.project_id === p.id);
      if (
        ms.length &&
        ms.every((t) => t.status === "done") === false &&
        !ms.some((t) => t.status === "todo" || t.status === "doing" || t.status === "submitted") &&
        ms.some((t) => t.status === "blocked")
      ) {
        out.push({
          id: "p:" + p.id,
          kind: "friction",
          severity: 3,
          title: p.title,
          why: "Projet à l'arrêt : toutes ses missions ouvertes sont bloquées.",
          target: { type: "project", id: p.id },
        });
      }
    }
  }
  const pending = s.inbox.filter((i) => !i.processed);
  if (pending.length) {
    const oldest = pending.reduce((a, b) => (a.created_at < b.created_at ? a : b));
    const age = daysBetween(parisDay(oldest.created_at), today);
    out.push({
      id: "i:" + oldest.id,
      kind: "triage",
      severity: age >= 3 ? 2 : 1,
      title: `${pending.length} capture${pending.length > 1 ? "s" : ""} à transformer`,
      why: age
        ? `La plus ancienne attend depuis ${age} jour${age > 1 ? "s" : ""}.`
        : "Capturées aujourd'hui : décide ce qu'elles deviennent.",
      target: { type: "inbox", id: oldest.id },
    });
  }
  const order: Record<SignalKind, number> = { decision: 0, friction: 1, risk: 2, triage: 3 };
  return out.sort(
    (a, b) =>
      b.severity - a.severity || order[a.kind] - order[b.kind] || a.title.localeCompare(b.title),
  );
}

// ─── Wins: what was really accomplished ───────────────────────────────────────
export function winsByDay(wins: Win[], today: string, days = 84): { day: string; count: number }[] {
  const counts = new Map<string, Set<string>>();
  for (const w of wins) {
    const d = parisDay(w.at);
    if (!counts.has(d)) counts.set(d, new Set());
    counts.get(d)!.add(w.task_id);
  }
  const out: { day: string; count: number }[] = [];
  const end = new Date(today + "T12:00:00Z");
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * DAY).toISOString().slice(0, 10);
    out.push({ day: d, count: counts.get(d)?.size ?? 0 });
  }
  return out;
}

/** Consecutive days with at least one validated mission, ending today (or yesterday if today is still empty). */
export function winStreak(series: { day: string; count: number }[]): number {
  let i = series.length - 1;
  if ((series[i]?.count ?? 0) === 0) i--;
  let n = 0;
  for (; i >= 0 && (series[i]?.count ?? 0) > 0; i--) n++;
  return n;
}

export function winsOn(s: Pick<Snapshot, "wins" | "tasks">, day: string): BizTask[] {
  const ids = new Set(s.wins.filter((w) => parisDay(w.at) === day).map((w) => w.task_id));
  return s.tasks.filter((t) => ids.has(t.id) && t.status === "done");
}

/** Executors cannot read os_audit: fall back to the last update of their validated missions. */
export function winsFromTasks(tasks: BizTask[]): Win[] {
  return tasks
    .filter((t) => t.status === "done" && t.updated_at)
    .map((t) => ({ task_id: t.id, at: t.updated_at! }));
}

// ─── Today ────────────────────────────────────────────────────────────────────
export function nextMoves(s: Snapshot, today: string, capacity: number): BizTask[] {
  const ready = s.tasks.filter(
    (m) =>
      m.assignee_id === s.userId &&
      (!m.depends_on ||
        m.dependency_ready === true ||
        s.tasks.some((d) => d.id === m.depends_on && d.status === "done")),
  );
  const chosen: BizTask[] = [];
  let remaining = Math.max(0, capacity);
  for (const m of rankMissions(ready, today)) {
    if (chosen.length === 3) break;
    if (effort(m) <= remaining) {
      chosen.push(m);
      remaining -= effort(m);
    }
  }
  return chosen;
}

/** The "why" chain of a mission: goal → project → mission. */
export function missionWhy(
  m: Mission,
  projects: Project[],
  goals: Goal[],
): { goal?: Goal | undefined; project?: Project | undefined } {
  const project = projects.find((p) => p.id === m.project_id);
  const goal = project?.goal_id ? goals.find((g) => g.id === project.goal_id) : undefined;
  return { goal, project };
}

// ─── Instruments ──────────────────────────────────────────────────────────────
export function instruments(s: Snapshot, today: string, weekStart: string) {
  const open = s.tasks.filter(isOpen);
  const scope = s.owner ? s.tasks : s.tasks.filter((t) => t.assignee_id === s.userId);
  const weekWins = new Set(s.wins.filter((w) => parisDay(w.at) >= weekStart).map((w) => w.task_id))
    .size;
  return {
    weekWins,
    decisions: s.owner ? s.tasks.filter((t) => t.status === "submitted").length : 0,
    awaitingMe: scope.filter((t) => t.status === "submitted").length,
    frictions: open.filter((t) => t.status === "blocked").length,
    overdue: open.filter((t) => isOverdue(t, today)).length,
    openMinutes: open.filter((t) => t.status !== "submitted").reduce((n, t) => n + effort(t), 0),
    validated: s.tasks.filter((t) => t.status === "done").length,
    total: s.tasks.length,
    inbox: s.inbox.filter((i) => !i.processed).length,
  };
}

/** One honest sentence for the top of the screen. */
export function headline(i: ReturnType<typeof instruments>, owner: boolean): string {
  const parts: string[] = [];
  if (owner && i.decisions)
    parts.push(
      `${i.decisions} décision${i.decisions > 1 ? "s" : ""} t'attend${i.decisions > 1 ? "ent" : ""}`,
    );
  if (i.frictions) parts.push(`${i.frictions} blocage${i.frictions > 1 ? "s" : ""}`);
  if (i.overdue) parts.push(`${i.overdue} retard${i.overdue > 1 ? "s" : ""}`);
  if (!parts.length)
    return i.total ? "Rien ne bloque. Exécute." : "Tout commence par une ambition.";
  return parts.join(" · ") + ".";
}

// ─── Crew ─────────────────────────────────────────────────────────────────────
export type CrewLane = {
  userId: string;
  name: string;
  pole: string;
  openMinutes: number;
  doing?: BizTask | undefined;
  blocked: number;
  overdue: number;
  awaiting: number;
  open: BizTask[];
};
export function crew(s: Snapshot, today: string, meLabel = "Moi"): CrewLane[] {
  const people = [
    { user_id: s.userId, display_name: meLabel, pole: "Direction générale" },
    ...s.members.filter((m) => m.user_id !== s.userId),
  ];
  return people.map((p) => {
    const open = s.tasks.filter((t) => t.assignee_id === p.user_id && isOpen(t));
    return {
      userId: p.user_id,
      name: p.display_name || p.user_id.slice(0, 8),
      pole: p.pole,
      openMinutes: open.filter((t) => t.status !== "submitted").reduce((n, t) => n + effort(t), 0),
      doing: open.find((t) => t.status === "doing"),
      blocked: open.filter((t) => t.status === "blocked").length,
      overdue: open.filter((t) => isOverdue(t, today)).length,
      awaiting: open.filter((t) => t.status === "submitted").length,
      open,
    };
  });
}

// ─── Portfolio ────────────────────────────────────────────────────────────────
export function orgPulse(tasks: Mission[], today: string) {
  const open = tasks.filter(isOpen);
  return {
    open: open.length,
    blocked: open.filter((t) => t.status === "blocked").length,
    overdue: open.filter((t) => isOverdue(t, today)).length,
    awaiting: open.filter((t) => t.status === "submitted").length,
    validated: tasks.length - open.length,
    total: tasks.length,
  };
}

export function formatMinutes(n: number): string {
  if (n < 60) return n + " min";
  const h = Math.floor(n / 60),
    m = n % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
