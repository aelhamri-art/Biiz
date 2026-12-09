// BIIZ "Aujourd'hui": one list of what deserves action now, merged from every space
// the signed-in person can read (RLS decides). Pure functions: rows in, view model out.

export type Space = "vendre" | "faire-connaitre" | "piloter";
export const SPACE_LABEL: Record<Space, string> = {
  vendre: "Vendre",
  "faire-connaitre": "Faire connaître",
  piloter: "Piloter",
};
export const SPACE_HREF: Record<Space, string> = {
  vendre: "/sales",
  "faire-connaitre": "/app",
  piloter: "/os",
};

export type WorkspaceRow = {
  id: string;
  name: string;
  app: string;
  company_id?: string | null | undefined;
};
export type NextActionRow = {
  id: string;
  workspace_id: string;
  account_id: string;
  label: string;
  next_action_date: string;
  assignee_id: string | null;
  created_by: string;
  done_at: string | null;
};
export type AccountRow = { id: string; name: string; stage: string };
export type ActivityRow = { actor_id: string; outcome: string; created_at: string };
export type MarketingTaskRow = {
  id: string;
  workspace_id: string;
  title: string;
  status: string;
  due_date: string | null;
  assignee_id: string | null;
  created_by: string;
};
export type ContentRow = {
  id: string;
  workspace_id: string;
  title: string;
  status: string;
  due_date: string | null;
  publish_date: string | null;
  platform: string | null;
  assignee_id: string | null;
};
export type OsOrgRow = {
  id: string;
  name: string;
  owner_id: string;
  company_id?: string | null | undefined;
};
export type OsTaskRow = {
  id: string;
  org_id: string;
  title: string;
  status: string;
  priority: string;
  due_on: string | null;
  assignee_id: string;
  effort_minutes: number | null;
};

export type TodayRows = {
  userId: string;
  workspaces: WorkspaceRow[];
  nextActions: NextActionRow[];
  accounts: AccountRow[];
  activities: ActivityRow[];
  tasks: MarketingTaskRow[];
  contents: ContentRow[];
  orgs: OsOrgRow[];
  osTasks: OsTaskRow[];
  /** null when the companies layer is not installed in this database yet. */
  companies?: { id: string; name: string; owner_id: string }[] | null | undefined;
  /** The signed-in person's role in each workspace they belong to. */
  roles?: { workspace_id: string; role: string }[] | undefined;
};

export type TodayItem = {
  id: string;
  space: Space;
  /** The workspace or Piloter organisation the item belongs to. */
  spaceId: string;
  title: string;
  detail: string;
  due: string | null;
  late: boolean;
  /** Higher first. */
  weight: number;
  href: string;
};

const DAY = 86_400_000;
export const addDaysIso = (iso: string, n: number) =>
  new Date(new Date(iso + "T12:00:00Z").getTime() + n * DAY).toISOString().slice(0, 10);
const daysLate = (due: string, today: string) =>
  Math.round(
    (new Date(today + "T12:00:00Z").getTime() - new Date(due + "T12:00:00Z").getTime()) / DAY,
  );
const dueLabel = (due: string | null, today: string) => {
  if (!due) return "";
  if (due < today) {
    const n = daysLate(due, today);
    return `en retard de ${n} j`;
  }
  if (due === today) return "aujourd'hui";
  if (due === addDaysIso(today, 1)) return "demain";
  return new Date(due + "T12:00:00Z").toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
};
const DONE_TASK = new Set(["termine"]);
const DONE_CONTENT = new Set(["publie"]);
const MINE = (assignee: string | null, creator: string, me: string) =>
  assignee === me || (!assignee && creator === me);

/** Everything due today or late, plus a short look-ahead, across spaces. */
export function todayItems(r: TodayRows, today: string, horizonDays = 2): TodayItem[] {
  const horizon = addDaysIso(today, horizonDays);
  const items: TodayItem[] = [];
  const account = new Map(r.accounts.map((a) => [a.id, a]));
  for (const a of r.nextActions) {
    if (a.done_at || !MINE(a.assignee_id, a.created_by, r.userId) || a.next_action_date > horizon)
      continue;
    const late = a.next_action_date < today;
    items.push({
      id: "na:" + a.id,
      space: "vendre",
      spaceId: a.workspace_id,
      title: a.label,
      detail: [account.get(a.account_id)?.name, dueLabel(a.next_action_date, today)]
        .filter(Boolean)
        .join(" · "),
      due: a.next_action_date,
      late,
      weight: (late ? 60 : a.next_action_date === today ? 45 : 10) + 5,
      href: `/sales?ws=${a.workspace_id}&account=${a.account_id}`,
    });
  }
  for (const t of r.tasks) {
    if (
      DONE_TASK.has(t.status) ||
      !MINE(t.assignee_id, t.created_by, r.userId) ||
      (t.due_date && t.due_date > horizon)
    )
      continue;
    const late = !!t.due_date && t.due_date < today;
    items.push({
      id: "tk:" + t.id,
      space: "faire-connaitre",
      spaceId: t.workspace_id,
      title: t.title,
      detail: [
        t.status === "bloque" ? "bloquée" : "",
        dueLabel(t.due_date, today) || "sans échéance",
      ]
        .filter(Boolean)
        .join(" · "),
      due: t.due_date,
      late,
      weight:
        (late ? 55 : t.due_date === today ? 40 : t.due_date ? 8 : 2) +
        (t.status === "bloque" ? 10 : 0),
      href: `/app?v=produire&s=taches&w=${t.workspace_id}`,
    });
  }
  for (const c of r.contents) {
    if (DONE_CONTENT.has(c.status)) continue;
    if (c.assignee_id && c.assignee_id !== r.userId) continue;
    const when = c.publish_date ?? c.due_date;
    if (!when || when > horizon) continue;
    const late = when < today;
    items.push({
      id: "ct:" + c.id,
      space: "faire-connaitre",
      spaceId: c.workspace_id,
      title: (c.publish_date ? "Publier : " : "Finaliser : ") + c.title,
      detail: [c.platform, dueLabel(when, today)].filter(Boolean).join(" · "),
      due: when,
      late,
      weight: late ? 58 : when === today ? 48 : 9,
      href: `/app?v=produire&s=contenus&w=${c.workspace_id}`,
    });
  }
  const owned = new Set(r.orgs.filter((o) => o.owner_id === r.userId).map((o) => o.id));
  for (const t of r.osTasks) {
    if (t.status === "done") continue;
    if (t.status === "submitted" && owned.has(t.org_id)) {
      items.push({
        id: "os-v:" + t.id,
        space: "piloter",
        spaceId: t.org_id,
        title: "Valider : " + t.title,
        detail: "preuve en attente de ton verdict",
        due: t.due_on,
        late: false,
        weight: 52,
        href: "/os",
      });
      continue;
    }
    if (t.assignee_id !== r.userId || t.status === "submitted") continue;
    const late = !!t.due_on && t.due_on < today;
    if (
      !late &&
      t.due_on !== today &&
      t.status !== "doing" &&
      t.status !== "blocked" &&
      t.priority !== "P0"
    )
      continue;
    items.push({
      id: "os:" + t.id,
      space: "piloter",
      spaceId: t.org_id,
      title: t.title,
      detail: [
        t.status === "blocked" ? "bloquée" : t.status === "doing" ? "en cours" : "",
        t.priority,
        dueLabel(t.due_on, today),
      ]
        .filter(Boolean)
        .join(" · "),
      due: t.due_on,
      late,
      weight:
        (late ? 57 : t.due_on === today ? 44 : 20) +
        (t.priority === "P0" ? 8 : 0) +
        (t.status === "doing" ? 4 : 0),
      href: "/os",
    });
  }
  return items.sort(
    (a, b) =>
      b.weight - a.weight ||
      (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
      a.title.localeCompare(b.title),
  );
}

/** Which spaces this person can enter, from what RLS returned. */
export function availableSpaces(r: Pick<TodayRows, "workspaces" | "orgs">): Space[] {
  const out: Space[] = [];
  if (r.workspaces.some((w) => w.app === "sales")) out.push("vendre");
  if (r.workspaces.some((w) => w.app === "marketing")) out.push("faire-connaitre");
  if (r.orgs.length) out.push("piloter");
  return out;
}

export function weekStartIso(today: string): string {
  const d = new Date(today + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** One fact per space, only from rows that exist. */
export function spacePulse(r: TodayRows, today: string) {
  const week = weekStartIso(today),
    weekEnd = addDaysIso(week, 6);
  const myCalls = r.activities.filter(
    (a) => a.actor_id === r.userId && a.created_at.slice(0, 10) >= week,
  );
  const useful = myCalls.filter(
    (a) => a.outcome === "repondu" || a.outcome === "r2" || a.outcome === "refus",
  ).length;
  const toPublish = r.contents.filter(
    (c) =>
      !DONE_CONTENT.has(c.status) &&
      c.publish_date &&
      c.publish_date >= week &&
      c.publish_date <= weekEnd,
  ).length;
  const published = r.contents.filter(
    (c) =>
      c.status === "publie" &&
      c.publish_date &&
      c.publish_date >= week &&
      c.publish_date <= weekEnd,
  ).length;
  const owned = new Set(r.orgs.filter((o) => o.owner_id === r.userId).map((o) => o.id));
  return {
    vendre: {
      calls: myCalls.length,
      useful,
      overdue: r.nextActions.filter(
        (a) =>
          !a.done_at && MINE(a.assignee_id, a.created_by, r.userId) && a.next_action_date < today,
      ).length,
    },
    "faire-connaitre": {
      toPublish,
      published,
      blocked: r.tasks.filter((t) => t.status === "bloque").length,
    },
    piloter: {
      open: r.osTasks.filter((t) => t.status !== "done" && t.assignee_id === r.userId).length,
      toValidate: r.osTasks.filter((t) => t.status === "submitted" && owned.has(t.org_id)).length,
      blocked: r.osTasks.filter((t) => t.status === "blocked").length,
    },
  };
}

/** Counts follow the list exactly: late, due today (undated only when it is a pending verdict or similar weight), then later. */
export function todayHeadline(items: TodayItem[], today: string): string {
  if (!items.length) return "Rien d'urgent. Avance sur ce qui compte.";
  const late = items.filter((i) => i.late).length;
  const now = items.filter((i) => !i.late && (i.due ? i.due <= today : i.weight >= 40)).length;
  const later = items.length - late - now;
  const parts: string[] = [];
  if (now) parts.push(`${now} pour aujourd'hui`);
  if (late) parts.push(`${late} en retard`);
  if (later) parts.push(`${later} plus tard`);
  return parts.join(", ") + ".";
}
