import { describe, expect, it } from "vitest";
import { companyCards, normalizeName, spacesOf, suggestCompanies } from "@/lib/companies";
import { todayItems, type TodayRows } from "@/lib/today";

const ME = "me";
const DAY = "2026-12-09";
const base = (over: Partial<TodayRows> = {}): TodayRows => ({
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
});

describe("companies", () => {
  it("normalises names across spaces", () => {
    expect(normalizeName("AXIUM")).toBe(normalizeName("Axium"));
    expect(normalizeName("Livroum Sales")).toBe("livroum");
    expect(normalizeName("Bassin Rénov")).toBe("bassinrenov");
  });

  it("suggests grouping only the unfiled spaces the person owns", () => {
    const r = base({
      workspaces: [
        { id: "w1", name: "AXIUM", app: "marketing", company_id: null },
        { id: "w2", name: "HADAL", app: "marketing", company_id: null },
        { id: "w3", name: "Livroum", app: "sales", company_id: null },
        { id: "w4", name: "Déjà rangé", app: "marketing", company_id: "c1" },
      ],
      orgs: [{ id: "o1", name: "Axium", owner_id: ME, company_id: null }],
      roles: [
        { workspace_id: "w1", role: "owner" },
        { workspace_id: "w2", role: "owner" },
        { workspace_id: "w3", role: "editor" },
        { workspace_id: "w4", role: "owner" },
      ],
    });
    const s = suggestCompanies(spacesOf(r));
    expect(s.map((g) => [g.name, g.spaces.map((x) => x.id)])).toEqual([
      ["AXIUM", ["w1", "o1"]],
      ["HADAL", ["w2"]],
    ]);
  });

  it("rolls today's items up to their company, loose spaces stay visible", () => {
    const r = base({
      companies: [{ id: "c1", name: "AXIUM", owner_id: ME }],
      workspaces: [
        { id: "w1", name: "AXIUM", app: "marketing", company_id: "c1" },
        { id: "w2", name: "HADAL", app: "marketing", company_id: null },
      ],
      tasks: [
        {
          id: "t1",
          workspace_id: "w1",
          title: "En retard",
          status: "a_faire",
          due_date: "2026-12-01",
          assignee_id: ME,
          created_by: ME,
        },
        {
          id: "t2",
          workspace_id: "w2",
          title: "Aujourd'hui",
          status: "a_faire",
          due_date: DAY,
          assignee_id: ME,
          created_by: ME,
        },
      ],
    });
    const cards = companyCards(r, todayItems(r, DAY), DAY);
    expect(cards.map((c) => [c.id, c.name, c.late, c.now, c.tone])).toEqual([
      ["c1", "AXIUM", 1, 0, "alerte"],
      [null, "HADAL", 0, 1, "ok"],
    ]);
  });

  it("works when the companies layer is not installed", () => {
    const r = base({
      companies: null,
      workspaces: [{ id: "w1", name: "ALPHA", app: "marketing" }],
    });
    expect(companyCards(r, [], DAY)).toEqual([
      {
        id: null,
        name: "ALPHA",
        spaces: [expect.objectContaining({ id: "w1" })],
        late: 0,
        now: 0,
        total: 0,
        tone: "calme",
      },
    ]);
  });
});
