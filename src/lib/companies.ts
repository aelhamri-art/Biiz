// Companies: the business that groups a person's spaces. Pure rules, no I/O.
// A company never grants access: it only groups spaces RLS already returned.
import { SPACE_LABEL, type Space, type TodayItem, type TodayRows } from "@/lib/today";

export type CompanyRow = { id: string; name: string; owner_id: string };

export type SpaceRef = {
  kind: "workspace" | "org";
  id: string;
  name: string;
  space: Space;
  companyId: string | null;
  /** The signed-in person owns this space, so they may file it into a company. */
  owned: boolean;
};

export type CompanyCard = {
  id: string | null;
  name: string;
  spaces: SpaceRef[];
  late: number;
  now: number;
  total: number;
  /** "calme" when nothing is due, "ok" when nothing is late, "alerte" otherwise. */
  tone: "calme" | "ok" | "alerte";
};

export function spacesOf(r: TodayRows): SpaceRef[] {
  const ownedWs = new Set(
    (r.roles ?? []).filter((m) => m.role === "owner").map((m) => m.workspace_id),
  );
  return [
    ...r.workspaces
      .filter((w) => w.app === "sales" || w.app === "marketing")
      .map<SpaceRef>((w) => ({
        kind: "workspace",
        id: w.id,
        name: w.name,
        space: w.app === "sales" ? "vendre" : "faire-connaitre",
        companyId: w.company_id ?? null,
        owned: ownedWs.has(w.id),
      })),
    ...r.orgs.map<SpaceRef>((o) => ({
      kind: "org",
      id: o.id,
      name: o.name,
      space: "piloter",
      companyId: o.company_id ?? null,
      owned: o.owner_id === r.userId,
    })),
  ];
}

const ORDER: Space[] = ["vendre", "faire-connaitre", "piloter"];
const bySpace = (a: SpaceRef, b: SpaceRef) =>
  ORDER.indexOf(a.space) - ORDER.indexOf(b.space) || a.name.localeCompare(b.name);

/** One card per company the person can see, then one per space that belongs to no company. */
export function companyCards(r: TodayRows, items: TodayItem[], today: string): CompanyCard[] {
  const spaces = spacesOf(r);
  const card = (id: string | null, name: string, own: SpaceRef[]): CompanyCard => {
    const ids = new Set(own.map((s) => s.id));
    const mine = items.filter((i) => ids.has(i.spaceId));
    const late = mine.filter((i) => i.late).length;
    const now = mine.filter((i) => !i.late && (i.due ? i.due <= today : i.weight >= 40)).length;
    return {
      id,
      name,
      spaces: own.sort(bySpace),
      late,
      now,
      total: mine.length,
      tone: late ? "alerte" : now ? "ok" : "calme",
    };
  };
  const cards = (r.companies ?? []).map((c) =>
    card(
      c.id,
      c.name,
      spaces.filter((s) => s.companyId === c.id),
    ),
  );
  const known = new Set((r.companies ?? []).map((c) => c.id));
  const loose = spaces.filter((s) => !s.companyId || !known.has(s.companyId));
  for (const s of loose) cards.push(card(null, s.name, [s]));
  return cards.sort(
    (a, b) => b.late - a.late || b.now - a.now || a.name.localeCompare(b.name, "fr"),
  );
}

export const normalizeName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(sales|marketing|os|vente|ventes|pilotage)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");

/** Spaces the person owns and has not filed yet, grouped by name: "AXIUM" (Faire connaître) + "Axium" (Piloter). */
export function suggestCompanies(spaces: SpaceRef[]): { name: string; spaces: SpaceRef[] }[] {
  const groups = new Map<string, SpaceRef[]>();
  for (const s of spaces) {
    if (s.companyId || !s.owned) continue;
    const k = normalizeName(s.name) || s.id;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  return [...groups.values()]
    .map((g) => {
      const sorted = [...g].sort(bySpace);
      // The longest spelling wins (it usually carries the full name); ties keep the space order.
      const name = sorted.reduce(
        (best, x) => (x.name.trim().length > best.length ? x.name.trim() : best),
        sorted[0]!.name.trim(),
      );
      return { name, spaces: sorted };
    })
    .sort((a, b) => b.spaces.length - a.spaces.length || a.name.localeCompare(b.name, "fr"));
}

export const spaceSummary = (spaces: SpaceRef[]) =>
  spaces.map((s) => SPACE_LABEL[s.space]).join(" · ");
