import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  LogOut,
  Megaphone,
  Radar,
  RefreshCw,
  Target,
} from "lucide-react";
import {
  availableSpaces,
  spacePulse,
  todayHeadline,
  todayItems,
  SPACE_HREF,
  SPACE_LABEL,
  type Space,
} from "@/lib/today";
import type { TodayData } from "@/lib/today-data";
import { MaximusBrief, MaximusDock, type MaximusAsk } from "./maximus";
import { companyCards, spacesOf, suggestCompanies } from "@/lib/companies";
import {
  cardKey,
  CompaniesBoard,
  FileSpaces,
  FirstCompany,
  type CompanyActions,
} from "./companies-board";

export const SPACE_COLOR: Record<Space, string> = {
  vendre: "var(--bz-amber)",
  "faire-connaitre": "var(--bz-sky)",
  piloter: "var(--bz-signal)",
};
const SPACE_ICON: Record<Space, ReactNode> = {
  vendre: <Target size={18} />,
  "faire-connaitre": <Megaphone size={18} />,
  piloter: <Radar size={18} />,
};
const SPACE_PROMISE: Record<Space, string> = {
  vendre: "Qui appeler, quoi conclure",
  "faire-connaitre": "Quoi publier, où, quand",
  piloter: "Où va l'entreprise",
};

const longDate = (day: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(day + "T12:00:00Z"));
const greeting = () => {
  const h = Number(
    new Intl.DateTimeFormat("fr-FR", {
      hour: "numeric",
      hour12: false,
      timeZone: "Europe/Paris",
    }).format(new Date()),
  );
  return h < 5 ? "Bonne nuit" : h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
};

export function TodayApp({
  userId,
  day,
  load,
  ask,
  banner,
  maximusDisabled,
  onSignOut,
  actions,
}: {
  userId: string;
  day: string;
  load: () => Promise<TodayData>;
  ask: MaximusAsk;
  banner?: ReactNode;
  maximusDisabled?: string | undefined;
  onSignOut?: (() => void) | undefined;
  /** Live only: creating and filing companies. Absent in the demo. */
  actions?: CompanyActions | undefined;
}) {
  const q = useQuery({
    queryKey: ["biiz-today", userId, day],
    queryFn: load,
    refetchOnWindowFocus: true,
  });
  const [filter, setFilter] = useState<Space | "all">("all");
  const rows = q.data;
  const items = useMemo(() => (rows ? todayItems(rows, day) : []), [rows, day]);
  const spaces = useMemo(() => (rows ? availableSpaces(rows) : []), [rows]);
  const pulse = useMemo(() => (rows ? spacePulse(rows, day) : null), [rows, day]);
  const [company, setCompany] = useState<string | null>(null);
  // Companies show once the layer is installed (rows.companies is null before migration 0017).
  const companiesOn = !!rows && rows.companies != null;
  const cards = useMemo(
    () => (rows && companiesOn ? companyCards(rows, items, day) : []),
    [rows, companiesOn, items, day],
  );
  const suggestions = useMemo(
    () => (rows && companiesOn ? suggestCompanies(spacesOf(rows)) : []),
    [rows, companiesOn],
  );
  const inCompany = useMemo(() => {
    const c = cards.find((x) => cardKey(x) === company);
    return c ? new Set(c.spaces.map((s) => s.id)) : null;
  }, [cards, company]);
  const shown = items.filter(
    (i) => (filter === "all" || i.space === filter) && (!inCompany || inCompany.has(i.spaceId)),
  );

  return (
    <div className="bz-scope bizos pb-36">
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-5">
        <div className="bz-dock mx-auto flex max-w-5xl items-center gap-3 rounded-[22px] px-4 py-2.5">
          <a href="/aujourdhui" className="flex items-center gap-2" aria-label="AXIUM HQ — Aujourd'hui">
            <BiizMark />
            <span className="hidden text-[15px] font-semibold tracking-tight min-[400px]:inline">
              AXIUM HQ
            </span>
          </a>
          <nav aria-label="Espaces" className="ml-auto flex items-center gap-0.5 sm:gap-1">
            {spaces.map((s) => (
              <a
                key={s}
                href={SPACE_HREF[s]}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1.5 text-[13px] text-[var(--bz-mute)] transition hover:bg-white/5 hover:text-white sm:px-3 sm:text-sm"
              >
                <span className="size-1.5 rounded-full" style={{ background: SPACE_COLOR[s] }} />
                {SPACE_LABEL[s]}
              </a>
            ))}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Se déconnecter"
                className="rounded-full p-2 text-[var(--bz-faint)] hover:bg-white/5 hover:text-white"
              >
                <LogOut size={16} />
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-3 pt-6 sm:px-5">
        {banner}
        <div className="bz-rise px-1 pb-1">
          <p className="bz-eyebrow">{longDate(day)}</p>
          <h1 className="mt-2 text-[clamp(30px,6vw,48px)] font-semibold leading-[1.04] tracking-[-.045em]">
            {greeting()}.<br />
            <span className="text-[var(--bz-mute)]">{rows ? todayHeadline(items, day) : " "}</span>
          </h1>
        </div>

        <MaximusBrief userId={userId} day={day} ask={ask} disabledReason={maximusDisabled} />

        {q.isError ? (
          <div className="bz-panel p-6 text-center">
            <p className="font-medium">Données indisponibles.</p>
            <p className="mt-1 text-sm text-[var(--bz-mute)]">
              {q.error instanceof Error ? q.error.message : ""} Rien n'est affiché à la place.
            </p>
            <button
              type="button"
              className="bz-btn bz-btn-primary mt-4"
              onClick={() => void q.refetch()}
            >
              <RefreshCw size={14} />
              Réessayer
            </button>
          </div>
        ) : !rows ? (
          <div className="bz-panel h-64 animate-pulse" aria-busy="true" />
        ) : (
          <>
            {cards.length > 1 && (
              <CompaniesBoard cards={cards} selected={company} onSelect={setCompany} />
            )}
            {actions && suggestions.length > 0 && cards.some((c) => !c.id) && (
              <FileSpaces
                suggestions={suggestions}
                actions={actions}
                onDone={() => void q.refetch()}
              />
            )}
            <section className="bz-panel bz-rise p-2 sm:p-3" style={{ animationDelay: ".05s" }}>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2 pt-3">
                <h2 className="text-lg font-semibold tracking-tight">
                  Maintenant
                  {inCompany && (
                    <span className="text-[var(--bz-mute)]">
                      {" "}
                      · {cards.find((x) => cardKey(x) === company)?.name}
                    </span>
                  )}
                </h2>
                {spaces.length > 1 && (
                  <div className="flex gap-1 overflow-x-auto">
                    {(["all", ...spaces] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={filter === s}
                        onClick={() => setFilter(s)}
                        className={
                          "shrink-0 rounded-full px-3 py-1.5 text-xs transition " +
                          (filter === s
                            ? "bg-white text-black"
                            : "text-[var(--bz-mute)] hover:bg-white/5")
                        }
                      >
                        {s === "all" ? `Tout · ${items.length}` : SPACE_LABEL[s]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {shown.length ? (
                <ul>
                  {shown.slice(0, 14).map((i) => (
                    <li key={i.id}>
                      <a
                        href={i.href}
                        className="group flex items-center gap-3 rounded-2xl px-3 py-3 transition hover:bg-white/[.04]"
                      >
                        <span
                          className="mt-0.5 h-8 w-1 shrink-0 rounded-full"
                          style={{
                            background: i.late ? "var(--bz-coral)" : SPACE_COLOR[i.space],
                            opacity: i.late ? 1 : 0.8,
                          }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium">{i.title}</span>
                          <span
                            className="mt-0.5 block truncate text-xs"
                            style={{ color: i.late ? "#ffb3aa" : "var(--bz-mute)" }}
                          >
                            <span style={{ color: SPACE_COLOR[i.space] }}>
                              {SPACE_LABEL[i.space]}
                            </span>
                            {i.detail ? " · " + i.detail : ""}
                          </span>
                        </span>
                        <ChevronRight
                          size={16}
                          className="shrink-0 text-[var(--bz-faint)] transition group-hover:translate-x-0.5 group-hover:text-white"
                        />
                      </a>
                    </li>
                  ))}
                  {shown.length > 14 && (
                    <li className="px-4 py-2 text-xs text-[var(--bz-faint)]">
                      + {shown.length - 14} autres dans leurs espaces
                    </li>
                  )}
                </ul>
              ) : (
                <div className="grid place-items-center py-12 text-center">
                  <Check className="mb-2 text-[var(--bz-signal)]" />
                  <p className="font-medium">Rien d'urgent ici.</p>
                  <p className="mt-1 text-sm text-[var(--bz-mute)]">
                    Ni retard ni échéance dans les deux jours.
                  </p>
                </div>
              )}
            </section>

            {pulse && spaces.length > 0 && (
              <section className="grid gap-3 sm:grid-cols-3">
                {spaces.map((s, n) => {
                  const facts: [number, string][] =
                    s === "vendre"
                      ? [
                          [pulse.vendre.calls, "appels cette semaine"],
                          [pulse.vendre.useful, "conversations utiles"],
                          [pulse.vendre.overdue, "relances en retard"],
                        ]
                      : s === "faire-connaitre"
                        ? [
                            [pulse["faire-connaitre"].toPublish, "à publier cette semaine"],
                            [pulse["faire-connaitre"].published, "publiés"],
                            [pulse["faire-connaitre"].blocked, "tâches bloquées"],
                          ]
                        : [
                            [pulse.piloter.open, "missions ouvertes"],
                            [pulse.piloter.toValidate, "à valider"],
                            [pulse.piloter.blocked, "bloquées"],
                          ];
                  return (
                    <a
                      key={s}
                      href={SPACE_HREF[s]}
                      className="bz-panel bz-hover bz-rise group block p-5"
                      style={{ animationDelay: `${0.08 + n * 0.04}s` }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="flex items-center gap-2 font-semibold"
                          style={{ color: SPACE_COLOR[s] }}
                        >
                          {SPACE_ICON[s]}
                          <span className="text-[var(--bz-ink)]">{SPACE_LABEL[s]}</span>
                        </span>
                        <ArrowUpRight
                          size={17}
                          className="text-[var(--bz-faint)] transition group-hover:text-white"
                        />
                      </div>
                      <p className="mt-1 text-xs text-[var(--bz-mute)]">{SPACE_PROMISE[s]}</p>
                      <div className="mt-5 grid grid-cols-3 gap-2">
                        {facts.map(([n2, l], k) => (
                          <div key={l}>
                            <div
                              className="bz-num text-2xl"
                              style={{
                                color: n2
                                  ? k === 2
                                    ? "var(--bz-coral)"
                                    : "var(--bz-ink)"
                                  : "var(--bz-faint)",
                              }}
                            >
                              {n2}
                            </div>
                            <div className="mt-0.5 text-[10.5px] leading-tight text-[var(--bz-mute)]">
                              {l}
                            </div>
                          </div>
                        ))}
                      </div>
                    </a>
                  );
                })}
              </section>
            )}
            {!spaces.length && companiesOn && actions ? (
              <FirstCompany actions={actions} onDone={() => void q.refetch()} />
            ) : (
              !spaces.length && (
                <div className="bz-panel p-6 text-center">
                  <p className="font-medium">Aucun espace pour l'instant.</p>
                  <p className="mt-1 text-sm text-[var(--bz-mute)]">
                    Demande une invitation, ou crée ta première activité dans{" "}
                    <a className="underline" href="/os">
                      Piloter
                    </a>
                    .
                  </p>
                </div>
              )
            )}
          </>
        )}
        <footer className="px-1 pt-6 text-xs text-[var(--bz-faint)]">AXIUM GROUP · 2027</footer>
      </main>

      <MaximusDock userId={userId} day={day} ask={ask} disabledReason={maximusDisabled} />
    </div>
  );
}

export function BiizMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden>
      <rect x="1" y="1" width="24" height="24" rx="8" fill="none" stroke="rgba(255,255,255,.25)" />
      <path
        d="M8 7.5v11h5.2a3 3 0 0 0 0-6H8m0 0h4.4a2.6 2.6 0 0 0 0-5.2H8"
        fill="none"
        stroke="var(--bz-ink)"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <circle cx="19.5" cy="7.5" r="2" fill="var(--bz-iris)" />
    </svg>
  );
}
