// Companies on the home page: the portfolio at a glance, filing loose spaces, and the first company.
import { useState } from "react";
import { Building2, Check, Loader2, Plus, Sparkles } from "lucide-react";
import { spaceSummary, type CompanyCard, type SpaceRef } from "@/lib/companies";
import { SPACE_LABEL, type Space } from "@/lib/today";

export type CompanyActions = {
  createCompany: (name: string, spaces: Space[]) => Promise<string>;
  link: (companyId: string, kind: SpaceRef["kind"], spaceId: string) => Promise<void>;
};

const COLOR: Record<Space, string> = {
  vendre: "var(--bz-amber)",
  "faire-connaitre": "var(--bz-sky)",
  piloter: "var(--bz-signal)",
};
const TONE = {
  alerte: "var(--bz-coral)",
  ok: "var(--bz-signal)",
  calme: "var(--bz-faint)",
} as const;

export const cardKey = (c: CompanyCard) => c.id ?? "space:" + (c.spaces[0]?.id ?? c.name);

export function CompaniesBoard({
  cards,
  selected,
  onSelect,
}: {
  cards: CompanyCard[];
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  return (
    <section aria-label="Entreprises" className="bz-rise" style={{ animationDelay: ".03s" }}>
      <div className="flex items-baseline justify-between px-1 pb-2">
        <h2 className="text-lg font-semibold tracking-tight">Entreprises</h2>
        {selected && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-xs text-[var(--bz-mute)] hover:text-white"
          >
            Tout afficher
          </button>
        )}
      </div>
      <div className="-mx-3 flex snap-x gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {cards.map((c) => {
          const key = cardKey(c);
          const on = selected === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(on ? null : key)}
              className={
                "bz-panel group relative min-w-[200px] snap-start overflow-hidden p-4 text-left transition hover:border-[var(--bz-line-hi)] sm:min-w-0 " +
                (on ? "ring-1 ring-[var(--bz-iris)]" : "") +
                (selected && !on ? " opacity-55" : "")
              }
            >
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-px"
                style={{
                  background: `linear-gradient(90deg, transparent, ${TONE[c.tone]}, transparent)`,
                }}
              />
              <div className="flex items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{
                    background: TONE[c.tone],
                    boxShadow: c.tone === "alerte" ? `0 0 12px ${TONE.alerte}` : "none",
                  }}
                />
                <p className="truncate font-semibold tracking-tight">{c.name}</p>
                {!c.id && (
                  <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wider text-[var(--bz-faint)]">
                    non rangé
                  </span>
                )}
              </div>
              <div className="mt-2 flex gap-1.5" aria-label={spaceSummary(c.spaces)}>
                {c.spaces.map((s) => (
                  <span
                    key={s.id}
                    title={`${SPACE_LABEL[s.space]} · ${s.name}`}
                    className="h-1 w-6 rounded-full"
                    style={{ background: COLOR[s.space] }}
                  />
                ))}
              </div>
              <div className="mt-4 flex items-end gap-5">
                {c.late > 0 && (
                  <span>
                    <span className="bz-num block text-2xl leading-none text-[var(--bz-coral)]">
                      {c.late}
                    </span>
                    <span className="mt-1 block text-[11px] text-[var(--bz-mute)]">en retard</span>
                  </span>
                )}
                {c.now > 0 && (
                  <span>
                    <span className="bz-num block text-2xl leading-none">{c.now}</span>
                    <span className="mt-1 block text-[11px] text-[var(--bz-mute)]">
                      aujourd'hui
                    </span>
                  </span>
                )}
                {!c.late && !c.now && (
                  <span className="text-sm text-[var(--bz-faint)]">Rien d'urgent</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function FileSpaces({
  suggestions,
  actions,
  onDone,
}: {
  suggestions: { name: string; spaces: SpaceRef[] }[];
  actions: CompanyActions;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(suggestions.map((_, i) => i)));
  const [names, setNames] = useState(() => suggestions.map((s) => s.name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loose = suggestions.reduce((n, s) => n + s.spaces.length, 0);

  async function run() {
    setBusy(true);
    setError("");
    try {
      for (const i of [...picked].sort()) {
        const s = suggestions[i]!;
        const id = await actions.createCompany(names[i]!.trim() || s.name, []);
        for (const sp of s.spaces) await actions.link(id, sp.kind, sp.id);
      }
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rangement impossible.");
      onDone();
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <div className="bz-panel bz-rise flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <Building2 size={18} className="shrink-0 text-[var(--bz-iris)]" />
        <p className="flex-1 text-sm text-[var(--bz-mute)]">
          <span className="text-white">
            {loose} espace{loose > 1 ? "s" : ""} ne {loose > 1 ? "sont rangés" : "est rangé"} dans
            aucune entreprise.
          </span>{" "}
          Range-les pour voir chaque entreprise d'un coup d'œil.
        </p>
        <button
          type="button"
          className="bz-btn bz-btn-primary shrink-0"
          onClick={() => setOpen(true)}
        >
          <Sparkles size={14} />
          Ranger
        </button>
      </div>
    );

  return (
    <div className="bz-panel bz-rise p-4 sm:p-5">
      <p className="font-semibold">Ranger tes espaces</p>
      <p className="mt-1 text-sm text-[var(--bz-mute)]">
        Regroupés par nom. Renomme ou décoche avant de valider ; rien d'autre ne change, les accès
        restent les mêmes.
      </p>
      <ul className="mt-4 space-y-2">
        {suggestions.map((s, i) => (
          <li
            key={i}
            className="flex items-center gap-3 rounded-2xl border border-[var(--bz-line)] px-3 py-2.5"
          >
            <button
              type="button"
              aria-pressed={picked.has(i)}
              aria-label={`Créer ${names[i]}`}
              onClick={() =>
                setPicked((p) => {
                  const n = new Set(p);
                  if (n.has(i)) n.delete(i);
                  else n.add(i);
                  return n;
                })
              }
              className={
                "grid size-5 shrink-0 place-items-center rounded-md border " +
                (picked.has(i)
                  ? "border-[var(--bz-iris)] bg-[var(--bz-iris)] text-black"
                  : "border-[var(--bz-line-hi)]")
              }
            >
              {picked.has(i) && <Check size={13} />}
            </button>
            <input
              aria-label="Nom de l'entreprise"
              value={names[i]}
              maxLength={80}
              onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? e.target.value : x)))}
              className="min-w-0 flex-1 bg-transparent font-medium outline-none"
            />
            <span className="hidden shrink-0 gap-1.5 sm:flex">
              {s.spaces.map((sp) => (
                <span
                  key={sp.id}
                  className="bz-chip text-[11px]"
                  style={{ color: COLOR[sp.space] }}
                >
                  {SPACE_LABEL[sp.space]}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="mt-3 text-sm text-[var(--bz-coral)]">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          className="bz-btn bz-btn-ghost"
          onClick={() => setOpen(false)}
          disabled={busy}
        >
          Plus tard
        </button>
        <button
          type="button"
          className="bz-btn bz-btn-primary"
          onClick={() => void run()}
          disabled={busy || !picked.size}
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          Créer {picked.size} entreprise{picked.size > 1 ? "s" : ""}
        </button>
      </div>
    </div>
  );
}

const ALL: Space[] = ["vendre", "faire-connaitre", "piloter"];
const WHY: Record<Space, string> = {
  vendre: "prospects, appels, pipeline",
  "faire-connaitre": "contenus, liens, performance",
  piloter: "objectifs, missions, procédures",
};

export function FirstCompany({ actions, onDone }: { actions: CompanyActions; onDone: () => void }) {
  const [name, setName] = useState("");
  const [spaces, setSpaces] = useState<Set<Space>>(() => new Set(ALL));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !spaces.size) return;
    setBusy(true);
    setError("");
    try {
      await actions.createCompany(
        name.trim(),
        ALL.filter((s) => spaces.has(s)),
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="bz-panel bz-rise p-5 sm:p-7">
      <p className="bz-eyebrow">Première étape</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">Quelle entreprise pilotes-tu ?</h2>
      <input
        autoFocus
        aria-label="Nom de l'entreprise"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        placeholder="Ex. Atelier Nova"
        className="bz-field mt-5 w-full text-lg"
      />
      <p className="mt-5 text-sm text-[var(--bz-mute)]">
        De quoi as-tu besoin ? Tu pourras en ajouter plus tard.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {ALL.map((s) => {
          const on = spaces.has(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setSpaces((p) => {
                  const n = new Set(p);
                  if (n.has(s)) n.delete(s);
                  else n.add(s);
                  return n;
                })
              }
              className={
                "rounded-2xl border p-3 text-left transition " +
                (on
                  ? "border-[var(--bz-line-hi)] bg-white/[.04]"
                  : "border-[var(--bz-line)] opacity-50")
              }
            >
              <span className="flex items-center gap-2 font-medium">
                <span className="size-2 rounded-full" style={{ background: COLOR[s] }} />
                {SPACE_LABEL[s]}
              </span>
              <span className="mt-1 block text-xs text-[var(--bz-mute)]">{WHY[s]}</span>
            </button>
          );
        })}
      </div>
      {error && <p className="mt-3 text-sm text-[var(--bz-coral)]">{error}</p>}
      <button
        type="submit"
        className="bz-btn bz-btn-primary mt-6"
        disabled={busy || !name.trim() || !spaces.size}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
        Créer mon entreprise
      </button>
    </form>
  );
}
