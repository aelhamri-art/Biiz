import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, RefreshCw, Sparkles, X } from "lucide-react";
import * as D from "@radix-ui/react-dialog";
import {
  MAXIMUS_LIMITS,
  consume,
  parseBrief,
  readBrief,
  remaining,
  saveBrief,
  type CachedBrief,
} from "@/lib/maximus";

export type MaximusAsk = (
  input:
    | { mode: "brief" }
    | { mode: "ask"; question: string; history: { role: "user" | "maximus"; text: string }[] },
) => Promise<{ text: string; truncated: boolean; at: string }>;

const SPACE_TONE: Record<string, string> = {
  vendre: "var(--bz-amber)",
  "faire connaître": "var(--bz-sky)",
  piloter: "var(--bz-signal)",
};
const tone = (space: string | null) =>
  space ? (SPACE_TONE[space.toLowerCase()] ?? "var(--bz-iris)") : "var(--bz-iris)";
const errText = (e: unknown) => {
  const m = e instanceof Error ? e.message : "";
  if (/unauthori[sz]ed|invalid token|jwt|401/i.test(m))
    return "Ta session a expiré : reconnecte-toi pour parler à Maximus.";
  if (/402|429|credit|rate/i.test(m))
    return "Maximus est saturé pour le moment. Réessaie dans quelques minutes.";
  return m || "Maximus est indisponible.";
};

export function MaximusMark({
  size = 22,
  thinking = false,
}: {
  size?: number;
  thinking?: boolean;
}) {
  return (
    <span
      aria-hidden
      className="relative inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      <span
        className={"absolute inset-0 rounded-full " + (thinking ? "bz-pulse" : "")}
        style={{
          background:
            "conic-gradient(from 200deg, var(--bz-iris), var(--bz-sky), var(--bz-signal), var(--bz-iris))",
          filter: "blur(.5px)",
        }}
      />
      <span className="absolute rounded-full bg-[#0b0d11]" style={{ inset: size * 0.16 }} />
      <span
        className="relative rounded-full"
        style={{
          width: size * 0.28,
          height: size * 0.28,
          background: "var(--bz-iris)",
          boxShadow: "0 0 10px var(--bz-iris)",
        }}
      />
    </span>
  );
}

/** The daily briefing: generated automatically once per person per day, then cached. */
export function MaximusBrief({
  userId,
  day,
  ask,
  disabledReason,
}: {
  userId: string;
  day: string;
  ask: MaximusAsk;
  disabledReason?: string | undefined;
}) {
  const [brief, setBrief] = useState<CachedBrief | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [refreshLeft, setRefreshLeft] = useState(0);
  const started = useRef(false);

  async function generate(isRefresh: boolean) {
    setState("loading");
    setError("");
    try {
      if (isRefresh) consume(localStorage, "refresh", userId, day);
      const r = await ask({ mode: "brief" });
      const b = { text: r.text, at: r.at, truncated: r.truncated };
      saveBrief(localStorage, userId, day, b);
      setBrief(b);
      setState("idle");
    } catch (e) {
      setError(errText(e));
      setState("error");
    } finally {
      setRefreshLeft(remaining(localStorage, "refresh", userId, day));
    }
  }

  useEffect(() => {
    if (disabledReason || started.current) return;
    started.current = true;
    const cached = readBrief(localStorage, userId, day);
    setRefreshLeft(remaining(localStorage, "refresh", userId, day));
    if (cached) setBrief(cached);
    else void generate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, day, disabledReason]);

  const parsed = brief ? parseBrief(brief.text) : null;
  return (
    <section
      aria-live="polite"
      className="bz-panel bz-rise relative overflow-hidden p-5 sm:p-7"
      style={{
        borderColor: "rgba(157,140,255,.28)",
        background:
          "linear-gradient(160deg, rgba(157,140,255,.10), rgba(108,196,255,.03) 45%, transparent 70%), var(--bz-panel)",
      }}
    >
      {state === "loading" && <div aria-hidden className="bz-scan absolute inset-x-0 top-0 h-px" />}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <MaximusMark thinking={state === "loading"} />
          <span className="text-sm font-semibold tracking-tight">Maximus</span>
          <span className="bz-eyebrow !text-[9.5px]">briefing du jour</span>
        </div>
        {brief && !disabledReason && (
          <button
            type="button"
            disabled={state === "loading" || refreshLeft === 0}
            onClick={() => void generate(true)}
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-[var(--bz-mute)] transition hover:bg-white/5 hover:text-white disabled:opacity-30"
            title={refreshLeft ? "Régénérer (1 fois par jour)" : "Régénération du jour utilisée"}
          >
            <RefreshCw size={12} className={state === "loading" ? "animate-spin" : ""} />
            Actualiser
          </button>
        )}
      </div>

      {disabledReason ? (
        <p className="mt-4 text-[15px] leading-relaxed text-[var(--bz-mute)]">{disabledReason}</p>
      ) : state === "loading" && !brief ? (
        <div className="mt-5 space-y-3" aria-label="Maximus prépare ton briefing">
          <p className="text-[15px] text-[var(--bz-mute)]">Je lis tes espaces…</p>
          {[78, 92, 64].map((w) => (
            <div
              key={w}
              className="h-3 animate-pulse rounded-full bg-white/[.06]"
              style={{ width: w + "%" }}
            />
          ))}
        </div>
      ) : state === "error" && !brief ? (
        <div className="mt-4">
          <p className="text-sm text-[var(--bz-coral)]">{error}</p>
          <button
            type="button"
            className="bz-btn bz-btn-ghost mt-3 !py-1.5 !text-xs"
            onClick={() => void generate(false)}
          >
            Réessayer
          </button>
        </div>
      ) : (
        parsed && (
          <div className="mt-4">
            <p className="text-[clamp(19px,2.4vw,24px)] font-medium leading-snug tracking-[-.02em]">
              {parsed.state || brief?.text}
            </p>
            {parsed.blocking && (
              <p className="mt-3 flex gap-2 text-sm text-[#ffb3aa]">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--bz-coral)]" />
                {parsed.blocking}
              </p>
            )}
            {parsed.priorities.length > 0 && (
              <ol className="mt-5 space-y-2">
                {parsed.priorities.map((p, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-3 rounded-2xl border border-[var(--bz-line)] bg-black/20 px-3.5 py-3"
                  >
                    <span className="bz-num mt-0.5 text-xs text-[var(--bz-faint)]">0{i + 1}</span>
                    <span className="min-w-0 flex-1 text-[14.5px] leading-snug">{p.text}</span>
                    {p.space && (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                        style={{
                          color: tone(p.space),
                          background: `color-mix(in oklab, ${tone(p.space)} 14%, transparent)`,
                        }}
                      >
                        {p.space}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {parsed.rest.length > 0 && (
              <p className="mt-3 text-sm text-[var(--bz-mute)]">{parsed.rest.join(" ")}</p>
            )}
            {state === "error" && <p className="mt-3 text-xs text-[var(--bz-coral)]">{error}</p>}
            <p className="mt-4 text-[11px] text-[var(--bz-faint)]">
              Lu à{" "}
              {brief &&
                new Date(brief.at).toLocaleTimeString("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
              dans tes données BIIZ{brief?.truncated ? " · vue partielle" : ""}. Maximus propose, tu
              décides.
            </p>
          </div>
        )
      )}
    </section>
  );
}

type Turn = { role: "user" | "maximus"; text: string; error?: boolean };
const SUGGESTIONS = [
  "Qui dois-je rappeler en premier ?",
  "Qu'est-ce qui bloque en ce moment ?",
  "Résume ma semaine en 3 lignes",
  "Sur quoi l'équipe doit-elle se concentrer ?",
];

/** Always-present ask bar (thumb zone on mobile) opening a focused conversation. */
export function MaximusDock({
  userId,
  day,
  ask,
  disabledReason,
  variant = "bar",
}: {
  userId: string;
  day: string;
  ask: MaximusAsk;
  disabledReason?: string | undefined;
  /** "bar": full ask bar (home). "orb": a floating button inside the other spaces. */
  variant?: "bar" | "orb" | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number>(MAXIMUS_LIMITS.asksPerDay);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLeft(remaining(localStorage, "asks", userId, day));
  }, [userId, day, open]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  async function send(question: string) {
    const q = question.trim().slice(0, MAXIMUS_LIMITS.questionChars);
    if (!q || busy || disabledReason) return;
    if (remaining(localStorage, "asks", userId, day) <= 0) {
      setTurns((t) => [
        ...t,
        {
          role: "maximus",
          text: "Plafond du jour atteint. Je serai de nouveau disponible demain.",
          error: true,
        },
      ]);
      return;
    }
    setOpen(true);
    setDraft("");
    setBusy(true);
    const history = turns
      .filter((t) => !t.error)
      .slice(-MAXIMUS_LIMITS.historyTurns)
      .map((t) => ({ role: t.role, text: t.text.slice(0, MAXIMUS_LIMITS.turnChars) }));
    setTurns((t) => [...t, { role: "user", text: q }]);
    try {
      setLeft(MAXIMUS_LIMITS.asksPerDay - consume(localStorage, "asks", userId, day));
      const r = await ask({ mode: "ask", question: q, history });
      setTurns((t) => [
        ...t,
        {
          role: "maximus",
          text: r.text + (r.truncated ? "\n\n(vue partielle de tes données)" : ""),
        },
      ]);
    } catch (e) {
      setTurns((t) => [...t, { role: "maximus", text: errText(e), error: true }]);
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(draft);
  };

  return (
    <>
      {variant === "orb" ? (
        <span className="bz-scope">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Demander à Maximus"
            title="Demander à Maximus"
            className="fixed bottom-[max(20px,env(safe-area-inset-bottom))] right-5 z-40 grid size-14 place-items-center rounded-full border border-[rgba(157,140,255,.35)] bg-[#0b0d12] shadow-[0_18px_50px_-12px_rgba(0,0,0,.85),0_0_0_6px_rgba(157,140,255,.08)] transition hover:scale-105"
          >
            <MaximusMark size={30} thinking={busy} />
          </button>
        </span>
      ) : (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-6 sm:px-5"
          style={{ background: "linear-gradient(to top, var(--bz-void) 35%, transparent)" }}
        >
          <form
            onSubmit={submit}
            className="bz-dock pointer-events-auto mx-auto flex max-w-2xl items-center gap-2 rounded-full p-1.5 pl-3 shadow-[0_20px_60px_-15px_rgba(0,0,0,.9)]"
            style={{ borderColor: "rgba(157,140,255,.3)" }}
          >
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Ouvrir Maximus"
              className="shrink-0"
            >
              <MaximusMark size={24} thinking={busy} />
            </button>
            <input
              aria-label="Demander à Maximus"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => {
                if (turns.length) setOpen(true);
              }}
              maxLength={MAXIMUS_LIMITS.questionChars}
              disabled={!!disabledReason}
              placeholder={disabledReason ? "Maximus indisponible ici" : "Demande à Maximus…"}
              className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-white outline-none placeholder:text-[var(--bz-faint)] disabled:opacity-50"
            />
            <button
              type="submit"
              aria-label="Envoyer"
              disabled={!draft.trim() || busy || !!disabledReason}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--bz-ink)] text-black transition disabled:opacity-25"
            >
              <ArrowUp size={17} />
            </button>
          </form>
        </div>
      )}
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <D.Content className="bz-scope fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-t-[28px] border border-b-0 border-[rgba(157,140,255,.28)] bg-[#0b0d12] outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:bottom-6 sm:rounded-[28px] sm:border-b">
            <div className="flex items-center justify-between px-5 pb-3 pt-4">
              <div className="flex items-center gap-2.5">
                <MaximusMark thinking={busy} />
                <D.Title className="text-[15px] font-semibold">Maximus</D.Title>
                <span className="bz-num text-[10.5px] text-[var(--bz-faint)]">
                  {left} question{left > 1 ? "s" : ""} restante{left > 1 ? "s" : ""} aujourd'hui
                </span>
              </div>
              <D.Close
                aria-label="Fermer"
                className="rounded-full p-2 text-[var(--bz-mute)] hover:bg-white/5"
              >
                <X size={17} />
              </D.Close>
            </div>
            <D.Description className="sr-only">
              Pose une question sur tes données BIIZ.
            </D.Description>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-4">
              {!turns.length && (
                <div className="py-4">
                  <p className="text-[15px] leading-relaxed text-[var(--bz-mute)]">
                    Je lis tes espaces Vendre, Faire connaître et Piloter, uniquement ce que tu as
                    le droit de voir. Je propose, tu décides : je ne modifie rien.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void send(s)}
                        className="rounded-full border border-[var(--bz-line-hi)] px-3.5 py-2 text-sm text-[var(--bz-ink)] transition hover:border-[var(--bz-iris)]"
                      >
                        <Sparkles size={12} className="mr-1.5 inline text-[var(--bz-iris)]" />
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {turns.map((t, i) =>
                t.role === "user" ? (
                  <p
                    key={i}
                    className="ml-auto w-fit max-w-[85%] rounded-[20px] rounded-br-md bg-white/[.08] px-4 py-2.5 text-[15px]"
                  >
                    {t.text}
                  </p>
                ) : (
                  <div key={i} className="flex gap-3">
                    <MaximusMark size={20} />
                    <p
                      className={
                        "min-w-0 flex-1 whitespace-pre-wrap text-[15px] leading-relaxed " +
                        (t.error ? "text-[var(--bz-coral)]" : "")
                      }
                    >
                      {t.text}
                    </p>
                  </div>
                ),
              )}
              {busy && (
                <div className="flex items-center gap-3 text-sm text-[var(--bz-mute)]">
                  <MaximusMark size={20} thinking />
                  Je regarde tes données…
                </div>
              )}
              <div ref={end} />
            </div>
            <form
              onSubmit={submit}
              className="flex items-center gap-2 border-t border-[var(--bz-line)] p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
            >
              <input
                aria-label="Ta question"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={MAXIMUS_LIMITS.questionChars}
                placeholder="Ta question…"
                className="bz-field !rounded-full"
              />
              <button
                type="submit"
                aria-label="Envoyer la question"
                disabled={!draft.trim() || busy}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--bz-iris)] text-black disabled:opacity-25"
              >
                <ArrowUp size={18} />
              </button>
            </form>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}
