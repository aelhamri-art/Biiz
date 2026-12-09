import { describe, expect, it } from "vitest";
import {
  goalTrajectory,
  headline,
  instruments,
  nextMoves,
  signals,
  winStreak,
  winsByDay,
  type BizTask,
  type Snapshot,
} from "@/lib/bizos";
import { sopFileName, sopTemplateHtml } from "@/components/bizos/sop-document";
import { demoBackend } from "@/components/bizos/backend";

const today = "2026-12-09";
const task = (o: Partial<BizTask> & Pick<BizTask, "id">): BizTask => ({
  org_id: "o",
  title: o.id,
  pole: "Sales",
  priority: "P1",
  due_on: null,
  expected: "x",
  status: "todo",
  evidence: "",
  blocker: "",
  assignee_id: "me",
  project_id: null,
  sop_id: null,
  created_at: "2026-12-01T10:00:00Z",
  effort_minutes: 60,
  ...o,
});
const snap = (o: Partial<Snapshot>): Snapshot => ({
  org: { id: "o", name: "Org", owner_id: "me" },
  owner: true,
  userId: "me",
  goals: [],
  projects: [],
  tasks: [],
  sops: [],
  inbox: [],
  members: [],
  decisions: [],
  wins: [],
  ...o,
});

describe("BizOS trajectories", () => {
  const goal = {
    id: "g",
    org_id: "o",
    title: "G",
    metric: "m",
    due_on: "2026-12-19",
    created_at: "2026-11-29T10:00:00Z",
  };
  const projects = [
    {
      id: "p",
      org_id: "o",
      title: "P",
      outcome: "",
      goal_id: "g",
      due_on: null,
      created_at: "2026-11-29T10:00:00Z",
    },
  ];
  it("flags a goal without missions as unplanned instead of inventing progress", () => {
    expect(goalTrajectory(goal, projects, [], today)).toMatchObject({
      state: "unplanned",
      completion: 0,
      missions: 0,
    });
  });
  it("compares validated share with elapsed time", () => {
    const behind = goalTrajectory(
      goal,
      projects,
      [task({ id: "a", project_id: "p" }), task({ id: "b", project_id: "p" })],
      today,
    );
    expect(behind.elapsed).toBeCloseTo(0.5, 1);
    expect(behind.state).toBe("behind");
    const ok = goalTrajectory(
      goal,
      projects,
      [task({ id: "a", project_id: "p", status: "done" }), task({ id: "b", project_id: "p" })],
      today,
    );
    expect(ok.state).toBe("on_track");
  });
  it("marks a past deadline as overdue", () => {
    expect(
      goalTrajectory(
        { ...goal, due_on: "2026-12-01" },
        projects,
        [task({ id: "a", project_id: "p" })],
        today,
      ).state,
    ).toBe("overdue");
  });
});

describe("BizOS signals", () => {
  it("ranks decisions, blockers and risks with their reason", () => {
    const s = snap({
      tasks: [
        task({ id: "late", due_on: "2026-12-05" }),
        task({ id: "sub", status: "submitted", evidence: "proof" }),
        task({ id: "blk", status: "blocked", blocker: "Devis absent", priority: "P0" }),
      ],
      inbox: [
        {
          id: "i",
          org_id: "o",
          body: "idée",
          created_at: "2026-12-02T10:00:00Z",
          processed: false,
        },
      ],
    });
    const out = signals(s, today);
    expect(out.map((x) => x.kind)).toEqual(["decision", "friction", "risk", "triage"]);
    expect(out[1]?.why).toContain("Devis absent");
    expect(out[2]?.why).toContain("4 jours");
  });
  it("never asks an executor to validate", () => {
    expect(
      signals(
        snap({ owner: false, tasks: [task({ id: "sub", status: "submitted", evidence: "p" })] }),
        today,
      ),
    ).toEqual([]);
  });
  it("is calm when nothing needs attention", () => {
    const s = snap({ tasks: [task({ id: "a" })] });
    expect(signals(s, today)).toEqual([]);
    expect(headline(instruments(s, today, "2026-12-07"), true)).toBe("Rien ne bloque. Exécute.");
  });
});

describe("BizOS wins and moves", () => {
  it("counts distinct validated missions per Paris day and the streak", () => {
    const series = winsByDay(
      [
        { task_id: "a", at: "2026-12-08T10:00:00Z" },
        { task_id: "a", at: "2026-12-08T11:00:00Z" },
        { task_id: "b", at: "2026-12-07T23:30:00Z" },
      ],
      today,
      5,
    );
    expect(series.map((d) => d.count)).toEqual([0, 0, 0, 2, 0]);
    expect(winStreak(series)).toBe(1);
  });
  it("picks at most three ready missions within the available time", () => {
    const s = snap({
      tasks: [
        task({ id: "big", effort_minutes: 200, priority: "P0" }),
        task({ id: "a", effort_minutes: 30 }),
        task({ id: "b", effort_minutes: 30 }),
        task({ id: "c", effort_minutes: 30 }),
        task({ id: "d", effort_minutes: 30 }),
        task({ id: "other", assignee_id: "x" }),
        task({ id: "waits", depends_on: "a", dependency_ready: false }),
      ],
    });
    expect(nextMoves(s, today, 120).map((m) => m.id)).toEqual(["a", "b", "c"]);
  });
});

describe("BizOS SOP templates", () => {
  it("renders a blank printable template with escaped steps", () => {
    const html = sopTemplateHtml(
      {
        title: "Lancement <client>",
        pole: "Delivery",
        version: 2,
        steps: "Relire le devis\n\nAppeler & confirmer",
      },
      "Axium",
    );
    expect(html).toContain("Lancement &lt;client&gt;");
    expect(html).toContain("Appeler &amp; confirmer");
    expect(html.match(/class="box"/g)).toHaveLength(2);
    expect(html).toContain("Validation — nom et signature");
    expect(sopFileName({ title: "Clôture & retour", version: 1 })).toBe(
      "SOP_Cloture-retour_v1.html",
    );
  });
});

describe("BizOS demo sandbox", () => {
  it("enforces the same validation rules as the live data", async () => {
    const b = demoBackend();
    const [org] = await b.listOrgs();
    const s = await b.load(org!);
    const todo = s.tasks.find((t) => t.status === "todo")!;
    await expect(b.transition(todo, "done", "", "", [])).rejects.toThrow();
    const sub = s.tasks.find((t) => t.status === "submitted")!;
    await b.transition(sub, "done", sub.evidence, sub.blocker, sub.checked_steps ?? []);
    const after = await b.load(org!);
    expect(after.tasks.find((t) => t.id === sub.id)?.status).toBe("done");
    expect(after.wins.some((w) => w.task_id === sub.id)).toBe(true);
  });
});
