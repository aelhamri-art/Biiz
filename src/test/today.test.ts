import { describe, expect, it } from "vitest";
import {
  availableSpaces,
  todayHeadline,
  todayItems,
  weekStartIso,
  type TodayRows,
} from "@/lib/today";
import {
  consume,
  MAXIMUS_LIMITS,
  parseBrief,
  quotaVerdict,
  readBrief,
  remaining,
  saveBrief,
  serverCap,
} from "@/lib/maximus";

const ME = "u-me";
const DAY = "2026-12-09";

function rows(over: Partial<TodayRows> = {}): TodayRows {
  return {
    userId: ME,
    workspaces: [],
    nextActions: [],
    accounts: [],
    activities: [],
    tasks: [],
    contents: [],
    orgs: [],
    osTasks: [],
    ...over,
  };
}

describe("todayItems", () => {
  it("keeps only my sales actions within the horizon, late first", () => {
    const r = rows({
      accounts: [{ id: "a1", name: "Arpège", stage: "proposal" }],
      nextActions: [
        {
          id: "1",
          workspace_id: "w",
          account_id: "a1",
          label: "Rappeler",
          next_action_date: "2026-12-08",
          assignee_id: ME,
          created_by: "x",
          done_at: null,
        },
        {
          id: "2",
          workspace_id: "w",
          account_id: "a1",
          label: "Pas à moi",
          next_action_date: DAY,
          assignee_id: "other",
          created_by: ME,
          done_at: null,
        },
        {
          id: "3",
          workspace_id: "w",
          account_id: "a1",
          label: "Créée par moi, sans responsable",
          next_action_date: DAY,
          assignee_id: null,
          created_by: ME,
          done_at: null,
        },
        {
          id: "4",
          workspace_id: "w",
          account_id: "a1",
          label: "Trop loin",
          next_action_date: "2026-12-20",
          assignee_id: ME,
          created_by: ME,
          done_at: null,
        },
        {
          id: "5",
          workspace_id: "w",
          account_id: "a1",
          label: "Faite",
          next_action_date: DAY,
          assignee_id: ME,
          created_by: ME,
          done_at: "2026-12-09T08:00:00Z",
        },
      ],
    });
    const items = todayItems(r, DAY);
    expect(items.map((i) => i.title)).toEqual(["Rappeler", "Créée par moi, sans responsable"]);
    expect(items[0]?.late).toBe(true);
    expect(items[0]?.detail).toContain("Arpège");
    expect(items[0]?.href).toBe("/sales?ws=w&account=a1");
  });

  it("turns submitted missions of orgs I own into verdicts, and hides others' missions", () => {
    const r = rows({
      orgs: [
        { id: "o1", name: "Nova", owner_id: ME },
        { id: "o2", name: "Autre", owner_id: "x" },
      ],
      osTasks: [
        {
          id: "t1",
          org_id: "o1",
          title: "Livrer la maquette",
          status: "submitted",
          priority: "P1",
          due_on: null,
          assignee_id: "bob",
          effort_minutes: null,
        },
        {
          id: "t2",
          org_id: "o2",
          title: "Pas mon org",
          status: "submitted",
          priority: "P1",
          due_on: null,
          assignee_id: "bob",
          effort_minutes: null,
        },
        {
          id: "t3",
          org_id: "o2",
          title: "Ma mission du jour",
          status: "todo",
          priority: "P2",
          due_on: DAY,
          assignee_id: ME,
          effort_minutes: 30,
        },
        {
          id: "t4",
          org_id: "o2",
          title: "Ma mission lointaine",
          status: "todo",
          priority: "P2",
          due_on: "2026-12-30",
          assignee_id: ME,
          effort_minutes: 30,
        },
      ],
    });
    expect(todayItems(r, DAY).map((i) => i.title)).toEqual([
      "Valider : Livrer la maquette",
      "Ma mission du jour",
    ]);
  });

  it("skips published content and content assigned to someone else", () => {
    const r = rows({
      contents: [
        {
          id: "c1",
          workspace_id: "w",
          title: "Reel",
          status: "a_valider",
          due_date: null,
          publish_date: DAY,
          platform: "Instagram",
          assignee_id: null,
        },
        {
          id: "c2",
          workspace_id: "w",
          title: "Publié",
          status: "publie",
          due_date: null,
          publish_date: DAY,
          platform: null,
          assignee_id: null,
        },
        {
          id: "c3",
          workspace_id: "w",
          title: "À Paul",
          status: "idee",
          due_date: DAY,
          publish_date: null,
          platform: null,
          assignee_id: "paul",
        },
      ],
    });
    expect(todayItems(r, DAY).map((i) => i.title)).toEqual(["Publier : Reel"]);
  });
});

describe("todayHeadline", () => {
  it("adds up exactly to the list length", () => {
    const r = rows({
      tasks: [
        {
          id: "1",
          workspace_id: "w",
          title: "En retard",
          status: "a_faire",
          due_date: "2026-12-07",
          assignee_id: ME,
          created_by: ME,
        },
        {
          id: "2",
          workspace_id: "w",
          title: "Aujourd'hui",
          status: "a_faire",
          due_date: DAY,
          assignee_id: ME,
          created_by: ME,
        },
        {
          id: "3",
          workspace_id: "w",
          title: "Demain",
          status: "a_faire",
          due_date: "2026-12-10",
          assignee_id: ME,
          created_by: ME,
        },
        {
          id: "4",
          workspace_id: "w",
          title: "Sans date",
          status: "a_faire",
          due_date: null,
          assignee_id: ME,
          created_by: ME,
        },
      ],
    });
    const items = todayItems(r, DAY);
    expect(items).toHaveLength(4);
    expect(todayHeadline(items, DAY)).toBe("1 pour aujourd'hui, 1 en retard, 2 plus tard.");
    expect(todayHeadline([], DAY)).toMatch(/Rien d'urgent/);
  });
});

describe("spaces", () => {
  it("lists only the spaces RLS returned", () => {
    expect(
      availableSpaces({ workspaces: [{ id: "w", name: "S", app: "sales" }], orgs: [] }),
    ).toEqual(["vendre"]);
    expect(
      availableSpaces({
        workspaces: [{ id: "w", name: "M", app: "marketing" }],
        orgs: [{ id: "o", name: "O", owner_id: ME }],
      }),
    ).toEqual(["faire-connaitre", "piloter"]);
  });
  it("starts the week on Monday", () => {
    expect(weekStartIso("2026-12-09")).toBe("2026-12-07");
    expect(weekStartIso("2026-12-13")).toBe("2026-12-07");
    expect(weekStartIso("2026-12-14")).toBe("2026-12-14");
  });
});

describe("Maximus", () => {
  function memory() {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  }

  it("parses the brief into state, blocker and at most 3 priorities", () => {
    const b = parseBrief(
      "Semaine solide côté ventes.\nBloque : 2 relances en retard.\nTes 3 priorités :\n→ [Vendre] Rappeler Arpège\n→ [Piloter] Valider la maquette\n→ Publier le Reel\n→ Une quatrième",
    );
    expect(b.state).toBe("Semaine solide côté ventes.");
    expect(b.blocking).toBe("2 relances en retard.");
    expect(b.priorities).toEqual([
      { space: "Vendre", text: "Rappeler Arpège" },
      { space: "Piloter", text: "Valider la maquette" },
      { space: null, text: "Publier le Reel" },
    ]);
  });

  it("counts the daily question cap per user and per day", () => {
    const s = memory();
    for (let i = 0; i < MAXIMUS_LIMITS.asksPerDay; i++) consume(s, "asks", ME, DAY);
    expect(remaining(s, "asks", ME, DAY)).toBe(0);
    expect(remaining(s, "asks", "someone-else", DAY)).toBe(MAXIMUS_LIMITS.asksPerDay);
    expect(remaining(s, "asks", ME, "2026-12-10")).toBe(MAXIMUS_LIMITS.asksPerDay);
  });

  it("caches one brief per user and per day", () => {
    const s = memory();
    expect(readBrief(s, ME, DAY)).toBeNull();
    saveBrief(s, ME, DAY, { text: "ok", at: "t", truncated: false });
    expect(readBrief(s, ME, DAY)?.text).toBe("ok");
    expect(readBrief(s, ME, "2026-12-10")).toBeNull();
  });

  it("refuses past the server cap and never spends without a counter", () => {
    expect(quotaVerdict(null)).toBe("ok");
    expect(quotaVerdict({ code: "P0001", message: "maximus_daily_cap" })).toBe("cap");
    expect(quotaVerdict({ code: "PGRST202", message: "Could not find the function" })).toBe(
      "unavailable",
    );
    expect(serverCap("brief")).toBe(2);
    expect(serverCap("ask")).toBe(MAXIMUS_LIMITS.asksPerDay);
  });
});
