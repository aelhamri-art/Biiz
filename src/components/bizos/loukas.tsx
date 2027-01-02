// Loukas studio (Piloter): a client brief becomes a cadrage, a live maquette, an SOP with missions,
// a recette and a launch — each step gated on proof, never on a promise.
import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Maximize2,
  Monitor,
  Plus,
  Printer,
  RefreshCw,
  Rocket,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { localDate } from "@/lib/os";
import type { Snapshot } from "@/lib/bizos";
import {
  BUILD_KINDS,
  KIND_LABEL,
  LOUKAS_LIMITS,
  STAGES,
  STAGE_LABEL,
  checkedCount,
  checklist,
  constructionBrief,
  gate,
  hasSpec,
  isHttpsUrl,
  launchGate,
  missionsFromSpec,
  previewDocument,
  sopFromSpec,
  totalDays,
  type Build,
  type BuildKind,
  type Spec,
  type Stage,
} from "@/lib/loukas";
import type { Backend } from "./backend";
import { Dot, ErrorLine, Modal, Ring, STATUS_COLOR, STATUS_LABEL, errorText } from "./primitives";
import { openSop, printSop } from "./sop-document";

export type LoukasAi = {
  plan: (i: { orgId: string; brief: string; client: string; kind?: BuildKind }) => Promise<Spec>;
  prototype: (i: { orgId: string; spec: Spec; note: string }) => Promise<{ html: string }>;
};

const STAGE_COLOR: Record<Stage, string> = {
  cadrage: "var(--bz-iris)",
  prototype: "var(--bz-sky)",
  construction: "var(--bz-amber)",
  recette: "var(--bz-coral)",
  en_ligne: "var(--bz-signal)",
};
const PRIORITY: Record<string, { label: string; color: string }> = {
  must: { label: "Indispensable", color: "var(--bz-signal)" },
  should: { label: "Important", color: "var(--bz-sky)" },
  could: { label: "Plus tard", color: "var(--bz-faint)" },
};

export function LoukasStudio({
  s,
  backend,
  ai,
  onOpenMission,
  onChanged,
}: {
  s: Snapshot;
  backend: Backend;
  ai?: LoukasAi | undefined;
  onOpenMission: (id: string) => void;
  onChanged: () => Promise<void>;
}) {
  const qc = useQueryClient();
  const key = ["loukas", backend.mode, s.org.id];
  const builds = useQuery({
    queryKey: key,
    queryFn: () => backend.listBuilds(s.org.id),
    retry: false,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const list = (builds.data ?? []).filter(b=>!b.native_mode);
  const current = list.find((b) => b.id === selected) ?? (composing ? undefined : list[0]);
  const reload = async () => {
    await qc.invalidateQueries({ queryKey: key });
  };

  if (builds.isError && errorText(builds.error) === "loukas_missing")
    return (
      <Shell>
        <div className="bz-panel p-8 text-center text-sm text-[var(--bz-mute)]">
          Loukas n'est pas encore installé dans la base de cette activité (migration 0018).
        </div>
      </Shell>
    );

  return (
    <Shell
      action={
        list.length > 0 && (
          <button
            type="button"
            className="bz-btn bz-btn-primary"
            onClick={() => {
              setComposing(true);
              setSelected(null);
            }}
          >
            <Plus size={15} />
            Nouveau projet client
          </button>
        )
      }
    >
      {builds.isLoading ? (
        <div className="bz-panel h-64 animate-pulse" />
      ) : builds.isError ? (
        <ErrorLine error={errorText(builds.error)} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          {list.length > 0 && (
            <ul
              className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible"
              aria-label="Projets clients"
            >
              {list.map((b) => (
                <li key={b.id} className="min-w-[240px] lg:min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(b.id);
                      setComposing(false);
                    }}
                    aria-current={current?.id === b.id ? "true" : undefined}
                    className={
                      "bz-panel bz-hover w-full p-4 text-left " +
                      (current?.id === b.id
                        ? "border-[var(--bz-line-hi)] bg-[var(--bz-panel-hi)]"
                        : "")
                    }
                  >
                    <p className="truncate font-medium">{b.title}</p>
                    <p className="mt-0.5 truncate text-xs text-[var(--bz-mute)]">
                      {[b.client, KIND_LABEL[b.kind]].filter(Boolean).join(" · ")}
                    </p>
                    <StageBar stage={b.stage} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className={list.length ? "" : "lg:col-span-2"}>
            {composing || !current ? (
              <Composer
                orgId={s.org.id}
                ai={ai}
                demo={backend.mode === "demo"}
                onCancel={list.length ? () => setComposing(false) : undefined}
                onCreated={async (input) => {
                  const id = await backend.createBuild(s.org.id, input);
                  await reload();
                  setSelected(id);
                  setComposing(false);
                }}
              />
            ) : (
              <BuildView
                key={current.id}
                b={current}
                s={s}
                backend={backend}
                ai={ai}
                onOpenMission={onOpenMission}
                onChanged={async () => {
                  await Promise.all([reload(), onChanged()]);
                }}
                onDeleted={async () => {
                  setSelected(null);
                  await reload();
                }}
              />
            )}
          </div>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <section className="bz-rise space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <LoukasMark />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Loukas</h1>
            <p className="text-sm text-[var(--bz-mute)]">
              Directeur de projets tech · du brief à la mise en ligne. Il propose, tu valides.
            </p>
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function LoukasMark({ size = 46 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="relative grid shrink-0 place-items-center rounded-2xl"
      style={{
        width: size,
        height: size,
        background:
          "conic-gradient(from 210deg, var(--bz-sky), var(--bz-iris), var(--bz-signal), var(--bz-sky))",
        boxShadow: "0 0 32px -6px rgba(124,92,255,.6)",
      }}
    >
      <span className="grid size-[calc(100%-4px)] place-items-center rounded-[14px] bg-[#0b0d12] font-mono text-lg font-bold">
        L
      </span>
    </span>
  );
}

function StageBar({ stage }: { stage: Stage }) {
  const at = STAGES.indexOf(stage);
  return (
    <div className="mt-3">
      <div className="flex gap-1">
        {STAGES.map((st, i) => (
          <span
            key={st}
            className="h-1 flex-1 rounded-full"
            style={{ background: i <= at ? STAGE_COLOR[stage] : "rgba(255,255,255,.08)" }}
          />
        ))}
      </div>
      <p className="bz-eyebrow mt-2" style={{ color: STAGE_COLOR[stage] }}>
        {STAGE_LABEL[stage]}
      </p>
    </div>
  );
}

function Composer({
  orgId,
  ai,
  demo,
  onCancel,
  onCreated,
}: {
  orgId: string;
  ai?: LoukasAi | undefined;
  demo: boolean;
  onCancel?: (() => void) | undefined;
  onCreated: (input: {
    title: string;
    client: string;
    kind: BuildKind;
    brief: string;
    spec: Spec;
  }) => Promise<void>;
}) {
  const [brief, setBrief] = useState("");
  const [client, setClient] = useState("");
  const [kind, setKind] = useState<BuildKind | "auto">("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = brief.trim().length >= 20 && !!ai && !busy;
  async function go() {
    if (!ai) return;
    setBusy(true);
    setError("");
    try {
      const spec = await ai.plan({
        orgId,
        brief: brief.trim(),
        client: client.trim(),
        ...(kind === "auto" ? {} : { kind }),
      });
      await onCreated({
        title: spec.title,
        client: spec.client,
        kind: spec.kind,
        brief: brief.trim(),
        spec,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="bz-panel overflow-hidden p-5 sm:p-7">
      {busy && <div className="bz-scan absolute inset-x-0 top-0 h-px" />}
      <p className="bz-eyebrow">Nouveau projet client</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        Raconte le projet comme tu l'expliquerais au client.
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-[var(--bz-mute)]">
        Loukas en tire un cadrage chiffré en jours, une stack, des jalons et des critères de
        recette. Tu relis, puis il dessine la maquette.
      </p>
      <textarea
        className="bz-field mt-5 min-h-40 text-[15px] leading-relaxed"
        value={brief}
        maxLength={LOUKAS_LIMITS.briefChars}
        onChange={(e) => setBrief(e.target.value)}
        placeholder="Ex. Un restaurant veut que ses clients commandent à emporter depuis leur téléphone, paient en ligne et reçoivent un SMS quand c'est prêt. Le patron veut voir les commandes en cuisine sur une tablette."
        disabled={busy}
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input
          className="bz-field"
          value={client}
          maxLength={120}
          onChange={(e) => setClient(e.target.value)}
          placeholder="Client (facultatif)"
          disabled={busy}
        />
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type de projet">
          {(["auto", ...BUILD_KINDS] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              disabled={busy}
              className={
                "rounded-full border px-3 py-2 text-xs transition " +
                (kind === k
                  ? "border-transparent bg-white text-black"
                  : "border-[var(--bz-line-hi)] text-[var(--bz-mute)] hover:text-white")
              }
            >
              {k === "auto" ? "Loukas choisit" : KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="bz-btn bz-btn-signal"
          disabled={!ready}
          onClick={() => void go()}
        >
          {busy ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
          {busy ? "Loukas cadre le projet…" : "Cadrer avec Loukas"}
        </button>
        {onCancel && !busy && (
          <button type="button" className="bz-btn bz-btn-ghost" onClick={onCancel}>
            Annuler
          </button>
        )}
        <span className="text-xs text-[var(--bz-faint)]">
          {demo
            ? "Démonstration : Loukas ne génère rien sur des données fictives. Ouvre le projet d'exemple."
            : !ai
              ? "Loukas est indisponible ici."
              : `Compte dans la limite du jour (${LOUKAS_LIMITS.buildsPerDay} générations).`}
        </span>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

function BuildView({
  b,
  s,
  backend,
  ai,
  onOpenMission,
  onChanged,
  onDeleted,
}: {
  b: Build;
  s: Snapshot;
  backend: Backend;
  ai?: LoukasAi | undefined;
  onOpenMission: (id: string) => void;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [view, setView] = useState<Stage>(b.stage);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const missions = useMemo(
    () => (b.project_id ? s.tasks.filter((t) => t.project_id === b.project_id) : []),
    [s.tasks, b.project_id],
  );
  if (!hasSpec(b)) return <ErrorLine error="Cadrage illisible pour ce projet." />;
  const spec = b.spec;
  const at = STAGES.indexOf(b.stage);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  }
  const advance = (to: Stage) =>
    run("advance", async () => {
      await backend.updateBuild(b, { stage: to });
      setView(to);
    });
  const toggle = (i: number) =>
    run("check", () =>
      backend.updateBuild(b, {
        checks: b.checks.includes(i) ? b.checks.filter((x) => x !== i) : [...b.checks, i],
      }),
    );
  const sop = s.sops.find((x) => x.id === b.sop_id);
  const leave = gate(b, missions);

  return (
    <article className="space-y-4">
      <div className="bz-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="bz-eyebrow">
              {[b.client, KIND_LABEL[b.kind], `${totalDays(spec)} jours ouvrés`]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-[28px]">
              {b.title}
            </h2>
            <p className="mt-1.5 max-w-2xl text-[15px] text-[var(--bz-mute)]">{spec.pitch}</p>
          </div>
          <button
            type="button"
            className="rounded-full p-2 text-[var(--bz-faint)] hover:bg-white/5 hover:text-[var(--bz-coral)]"
            aria-label="Supprimer ce projet Loukas"
            onClick={() => {
              if (
                window.confirm(
                  "Supprimer ce projet Loukas ? Les missions et la procédure déjà créées restent.",
                )
              )
                void run("delete", async () => {
                  await backend.deleteBuild(b);
                  await onDeleted();
                });
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
        <ol className="mt-6 grid grid-cols-5 gap-1" aria-label="Parcours">
          {STAGES.map((st, i) => {
            const done = i < at || b.stage === "en_ligne";
            const here = i === at;
            // The launch checklist opens once the recette is complete; "En ligne" is declared there.
            const reachable = i <= at || (st === "en_ligne" && b.stage === "recette" && leave.ok);
            return (
              <li key={st}>
                <button
                  type="button"
                  disabled={!reachable}
                  onClick={() => setView(st)}
                  aria-current={view === st ? "step" : undefined}
                  className="group w-full text-left disabled:cursor-default"
                >
                  <span
                    className={
                      "block h-1.5 rounded-full transition " +
                      (here && b.stage !== "en_ligne" ? "bz-pulse" : "")
                    }
                    style={{
                      background: reachable ? STAGE_COLOR[st] : "rgba(255,255,255,.07)",
                      boxShadow: reachable ? `0 0 16px ${STAGE_COLOR[st]}` : undefined,
                      opacity: done || here ? 1 : 0.5,
                    }}
                  />
                  <span
                    className={
                      "mt-2 flex items-center gap-1.5 text-[11px] sm:text-xs " +
                      (view === st
                        ? "text-white"
                        : reachable
                          ? "text-[var(--bz-mute)]"
                          : "text-[var(--bz-faint)]")
                    }
                  >
                    {done && <Check size={12} style={{ color: STAGE_COLOR[st] }} />}
                    {STAGE_LABEL[st]}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <ErrorLine error={error} />

      {view === "cadrage" && (
        <Cadrage spec={spec}>
          {b.stage === "cadrage" && (
            <>
              <button
                type="button"
                className="bz-btn bz-btn-signal"
                disabled={!!busy || !ai}
                onClick={() =>
                  void run("proto", async () => {
                    const { html } = await ai!.prototype({ orgId: b.org_id, spec, note: "" });
                    await backend.updateBuild(b, { prototype_html: html, stage: "prototype" });
                    setView("prototype");
                  })
                }
              >
                {busy === "proto" ? (
                  <RefreshCw size={15} className="animate-spin" />
                ) : (
                  <Sparkles size={15} />
                )}
                {busy === "proto"
                  ? "Loukas dessine la maquette…"
                  : "Valider et dessiner la maquette"}
              </button>
              {!ai && (
                <span className="text-xs text-[var(--bz-faint)]">
                  Génération indisponible en démonstration.
                </span>
              )}
            </>
          )}
          <CopyBrief spec={spec} />
        </Cadrage>
      )}

      {view === "prototype" && b.prototype_html && (
        <Maquette
          html={b.prototype_html}
          title={b.title}
          busy={busy}
          ai={ai}
          onRegenerate={(note) =>
            run("proto", async () => {
              const { html } = await ai!.prototype({ orgId: b.org_id, spec, note });
              await backend.updateBuild(b, { prototype_html: html });
            })
          }
        >
          {b.stage === "prototype" && (
            <button
              type="button"
              className="bz-btn bz-btn-signal"
              disabled={!!busy}
              onClick={() =>
                void run("launch", async () => {
                  await backend.launchBuild(
                    b,
                    spec,
                    sopFromSpec(spec),
                    missionsFromSpec(spec, localDate()),
                  );
                  setView("construction");
                })
              }
            >
              {busy === "launch" ? (
                <RefreshCw size={15} className="animate-spin" />
              ) : (
                <Rocket size={15} />
              )}
              Valider la maquette et lancer la construction
            </button>
          )}
        </Maquette>
      )}

      {view === "construction" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="bz-panel p-5">
            <p className="bz-eyebrow">Missions du projet</p>
            {missions.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--bz-mute)]">
                Les missions apparaîtront après le lancement.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--bz-line)]">
                {[...missions]
                  .sort((x, y) => (x.due_on ?? "").localeCompare(y.due_on ?? ""))
                  .map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => onOpenMission(m.id)}
                        className="flex w-full items-center gap-3 py-3 text-left hover:text-white"
                      >
                        <Dot color={STATUS_COLOR[m.status]} />
                        <span className="min-w-0 flex-1 truncate text-sm">
                          {m.title.replace(`${spec.title} · `, "")}
                        </span>
                        <span className="text-xs text-[var(--bz-mute)]">
                          {STATUS_LABEL[m.status]}
                        </span>
                        <span className="bz-num w-14 text-right text-xs text-[var(--bz-faint)]">
                          {m.due_on?.slice(5) ?? ""}
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>
          <div className="space-y-4">
            <div className="bz-panel grid place-items-center p-5">
              <Ring
                value={
                  missions.length
                    ? missions.filter((m) => m.status === "done").length / missions.length
                    : 0
                }
                color="var(--bz-amber)"
              >
                <span className="flex flex-col items-center">
                  <span className="bz-num text-3xl">
                    {missions.filter((m) => m.status === "done").length}/{missions.length}
                  </span>
                  <span className="text-[11px] text-[var(--bz-mute)]">validées</span>
                </span>
              </Ring>
            </div>
            {sop && (
              <div className="bz-panel p-5">
                <p className="bz-eyebrow">Procédure de livraison</p>
                <p className="mt-2 text-sm font-medium">{sop.title}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="bz-btn bz-btn-ghost"
                    onClick={() => openSop(sop, s.org.name)}
                  >
                    <ExternalLink size={14} />
                    Ouvrir
                  </button>
                  <button
                    type="button"
                    className="bz-btn bz-btn-ghost"
                    onClick={() => printSop(sop, s.org.name)}
                  >
                    <Printer size={14} />
                    Imprimer
                  </button>
                </div>
              </div>
            )}
            <CopyBrief spec={spec} block />
          </div>
          {b.stage === "construction" && (
            <Next
              gateWhy={leave.ok ? "" : leave.why}
              busy={busy}
              label="Passer en recette"
              onGo={() => void advance("recette")}
            />
          )}
        </div>
      )}

      {view === "recette" && (
        <Checklist
          title="Recette client"
          hint="Chaque critère se vérifie devant le client, sur l'environnement de préproduction."
          items={checklist(spec).recette}
          offset={0}
          checks={b.checks}
          disabled={b.stage !== "recette" || !!busy}
          onToggle={toggle}
        >
          {b.stage === "recette" && (
            <Next
              gateWhy={leave.ok ? "" : leave.why}
              busy={busy}
              label="Préparer la mise en ligne"
              onGo={() => setView("en_ligne")}
            />
          )}
        </Checklist>
      )}

      {view === "en_ligne" && (
        <Launch b={b} spec={spec} busy={busy} onToggle={toggle} run={run} backend={backend} />
      )}
    </article>
  );
}

function Next({
  gateWhy,
  busy,
  label,
  onGo,
}: {
  gateWhy: string;
  busy: string;
  label: string;
  onGo: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 xl:col-span-2">
      <button
        type="button"
        className="bz-btn bz-btn-primary"
        disabled={!!gateWhy || !!busy}
        onClick={onGo}
      >
        {label}
        <ArrowRight size={15} />
      </button>
      {gateWhy && <span className="text-xs text-[var(--bz-mute)]">{gateWhy}</span>}
    </div>
  );
}

function Cadrage({ spec, children }: { spec: Spec; children: ReactNode }) {
  const total = spec.milestones.reduce((n, m) => n + m.days, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="bz-panel p-5 lg:col-span-2">
        <p className="bz-eyebrow">Jalons · {total} jours de construction</p>
        <div className="mt-4 flex gap-1.5">
          {spec.milestones.map((m, i) => (
            <div key={i} style={{ flexGrow: m.days }} className="min-w-0">
              <div
                className="h-2 rounded-full"
                style={{
                  background: `linear-gradient(90deg, var(--bz-iris), var(--bz-sky))`,
                  opacity: 0.45 + (0.55 * (i + 1)) / spec.milestones.length,
                }}
              />
              <p className="mt-2 truncate text-sm font-medium">{m.title}</p>
              <p className="line-clamp-2 text-xs text-[var(--bz-mute)]">{m.deliverable}</p>
              <p className="bz-num mt-1 text-xs text-[var(--bz-faint)]">{m.days} j</p>
            </div>
          ))}
        </div>
      </div>
      <div className="bz-panel p-5">
        <p className="bz-eyebrow">Fonctionnalités</p>
        <ul className="mt-3 space-y-2.5">
          {spec.features.map((f, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-1.5">
                <Dot color={PRIORITY[f.priority]?.color ?? "var(--bz-mute)"} />
              </span>
              <span className="min-w-0">
                <span className="text-sm">{f.name}</span>
                {f.why && <span className="block text-xs text-[var(--bz-mute)]">{f.why}</span>}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          {Object.values(PRIORITY).map((p) => (
            <span key={p.label} className="bz-chip">
              <Dot color={p.color} />
              {p.label}
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-4">
        <div className="bz-panel p-5">
          <p className="bz-eyebrow">Stack</p>
          <dl className="mt-3 space-y-2.5">
            {spec.stack.map((x, i) => (
              <div key={i} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
                <dt className="text-[var(--bz-mute)]">{x.layer}</dt>
                <dd>
                  {x.choice}
                  {x.why && <span className="block text-xs text-[var(--bz-faint)]">{x.why}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="bz-panel p-5">
          <p className="bz-eyebrow">Pour qui</p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {spec.users.map((u, i) => (
              <li key={i}>{u}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="bz-panel p-5">
        <p className="bz-eyebrow">Critères de recette</p>
        <ul className="mt-3 space-y-2 text-sm">
          {spec.acceptance.map((a, i) => (
            <li key={i} className="flex gap-2.5">
              <Check size={15} className="mt-0.5 shrink-0 text-[var(--bz-signal)]" />
              {a}
            </li>
          ))}
        </ul>
      </div>
      <div className="bz-panel p-5">
        <p className="bz-eyebrow">Risques et parades</p>
        {spec.risks.length ? (
          <ul className="mt-3 space-y-2 text-sm">
            {spec.risks.map((r, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-1.5">
                  <Dot color="var(--bz-amber)" />
                </span>
                {r}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-[var(--bz-mute)]">Aucun risque majeur relevé.</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 lg:col-span-2">{children}</div>
    </div>
  );
}

function CopyBrief({ spec, block }: { spec: Spec; block?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={"bz-btn bz-btn-ghost " + (block ? "w-full justify-center" : "")}
      onClick={() => {
        void navigator.clipboard.writeText(constructionBrief(spec)).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        });
      }}
    >
      {done ? <Check size={14} /> : <Copy size={14} />}
      {done ? "Brief copié" : "Copier le brief de construction"}
    </button>
  );
}

function Maquette({
  html,
  title,
  busy,
  ai,
  onRegenerate,
  children,
}: {
  html: string;
  title: string;
  busy: string;
  ai?: LoukasAi | undefined;
  onRegenerate: (note: string) => Promise<void>;
  children: ReactNode;
}) {
  const [device, setDevice] = useState<"desk" | "phone">("desk");
  const [full, setFull] = useState(false);
  const [note, setNote] = useState("");
  const doc = useMemo(() => previewDocument(html), [html]);
  const frame = (h: string) => (
    <iframe
      title={`Maquette ${title}`}
      srcDoc={doc}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      className="block h-full w-full border-0 bg-white"
      style={{ height: h }}
    />
  );
  return (
    <div className="space-y-4">
      <div className="bz-panel overflow-hidden p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="flex gap-1.5 pl-1" aria-hidden>
            <span className="size-2.5 rounded-full bg-[var(--bz-coral)]/70" />
            <span className="size-2.5 rounded-full bg-[var(--bz-amber)]/70" />
            <span className="size-2.5 rounded-full bg-[var(--bz-signal)]/70" />
          </span>
          <span className="bz-chip ml-2">
            Maquette Loukas · aucune donnée réelle, aucun appel réseau
          </span>
          <div className="ml-auto flex gap-1 rounded-full bg-white/[.04] p-1">
            {(
              [
                ["desk", <Monitor key="d" size={14} />, "Bureau"],
                ["phone", <Smartphone key="p" size={14} />, "Mobile"],
              ] as const
            ).map(([k, icon, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={device === k}
                onClick={() => setDevice(k)}
                className={
                  "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs " +
                  (device === k ? "bg-white text-black" : "text-[var(--bz-mute)]")
                }
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="rounded-full p-2 text-[var(--bz-mute)] hover:bg-white/5"
            aria-label="Plein écran"
            onClick={() => setFull(true)}
          >
            <Maximize2 size={15} />
          </button>
          <a
            className="rounded-full p-2 text-[var(--bz-mute)] hover:bg-white/5"
            aria-label="Télécharger la maquette"
            href={"data:text/html;charset=utf-8," + encodeURIComponent(html)}
            download={`maquette-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.html`}
          >
            <Download size={15} />
          </a>
        </div>
        <div
          className={
            "mx-auto overflow-hidden rounded-[18px] border border-[var(--bz-line-hi)] transition-all duration-500 " +
            (device === "phone" ? "max-w-[390px] rounded-[36px] border-[6px] border-[#1a1d24]" : "")
          }
          style={{ boxShadow: "0 30px 80px -30px rgba(124,92,255,.45)" }}
        >
          {frame(device === "phone" ? "720px" : "600px")}
        </div>
      </div>
      {ai && (
        <div className="bz-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <input
            className="bz-field"
            value={note}
            maxLength={600}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ajuster : « plus clair », « ajoute le panier », « style luxe »…"
          />
          <button
            type="button"
            className="bz-btn bz-btn-ghost shrink-0"
            disabled={!!busy}
            onClick={() => void onRegenerate(note).then(() => setNote(""))}
          >
            {busy === "proto" ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            {busy === "proto" ? "Loukas redessine…" : "Redessiner"}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
      <Modal open={full} onOpenChange={setFull} title={`Maquette · ${title}`}>
        <div className="-mx-2 overflow-hidden rounded-xl">{frame("70vh")}</div>
      </Modal>
    </div>
  );
}

function Checklist({
  title,
  hint,
  items,
  offset,
  checks,
  disabled,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  items: string[];
  offset: number;
  checks: number[];
  disabled: boolean;
  onToggle: (i: number) => Promise<void>;
  children?: ReactNode;
}) {
  const done = checkedCount(checks, offset, items.length);
  return (
    <div className="bz-panel p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="bz-eyebrow">{title}</p>
          <p className="mt-1 text-sm text-[var(--bz-mute)]">{hint}</p>
        </div>
        <span className="bz-num text-2xl">
          {done}/{items.length}
        </span>
      </div>
      <div className="bz-track mt-4">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-[var(--bz-signal)] transition-all"
          style={{ width: `${(done / Math.max(items.length, 1)) * 100}%` }}
        />
      </div>
      <ul className="mt-4 space-y-1">
        {items.map((it, i) => {
          const on = checks.includes(offset + i);
          return (
            <li key={i}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={disabled}
                onClick={() => void onToggle(offset + i)}
                className="flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left text-sm hover:bg-white/[.03] disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span
                  className={
                    "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition " +
                    (on
                      ? "border-transparent bg-[var(--bz-signal)] text-black"
                      : "border-[var(--bz-line-hi)]")
                  }
                >
                  {on && <Check size={13} strokeWidth={3} />}
                </span>
                <span
                  className={
                    on ? "text-[var(--bz-mute)] line-through decoration-[var(--bz-faint)]" : ""
                  }
                >
                  {it}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {children && <div className="mt-5 flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}

function Launch({
  b,
  spec,
  busy,
  onToggle,
  run,
  backend,
}: {
  b: Build;
  spec: Spec;
  busy: string;
  onToggle: (i: number) => Promise<void>;
  run: (label: string, fn: () => Promise<void>) => Promise<void>;
  backend: Backend;
}) {
  const [url, setUrl] = useState(b.live_url ?? "");
  const { recette, launch } = checklist(spec);
  const live = b.stage === "en_ligne";
  const g = launchGate({ ...b, live_url: url.trim() || null });
  const shown = b.live_url && isHttpsUrl(b.live_url) ? b.live_url : null;
  return (
    <div className="space-y-4">
      {live && (
        <div className="bz-panel bz-glow overflow-hidden p-6 text-center sm:p-8">
          <p className="bz-eyebrow text-[var(--bz-signal)]">En ligne</p>
          <h3 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            {spec.title} est en production.
          </h3>
          {shown && (
            <a
              href={shown}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-3 inline-flex items-center gap-2 text-[var(--bz-signal)] hover:underline"
            >
              <Globe size={15} />
              {shown.replace(/^https:\/\//, "")}
            </a>
          )}
        </div>
      )}
      <Checklist
        title="Mise en ligne"
        hint="Rien ne part en production sans ces points. Ils sont aussi dans la procédure."
        items={launch}
        offset={recette.length}
        checks={b.checks}
        disabled={live || !!busy}
        onToggle={onToggle}
      >
        {!live && (
          <>
            <input
              className="bz-field sm:max-w-md"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://adresse-de-production.fr"
            />
            <button
              type="button"
              className="bz-btn bz-btn-signal"
              disabled={!g.ok || !!busy}
              onClick={() =>
                void run("live", () =>
                  backend.updateBuild(b, { live_url: url.trim(), stage: "en_ligne" }),
                )
              }
            >
              <Rocket size={15} />
              Déclarer en ligne
            </button>
            {!g.ok && <span className="text-xs text-[var(--bz-mute)]">{g.why}</span>}
          </>
        )}
      </Checklist>
      {shown && (
        <div className="bz-panel overflow-hidden p-3">
          <div className="mb-2 flex items-center justify-between px-1 text-xs text-[var(--bz-mute)]">
            <span>Aperçu du site en production</span>
            <a
              href={shown}
              target="_blank"
              rel="noreferrer noopener"
              className="flex items-center gap-1 hover:text-white"
            >
              Ouvrir <ExternalLink size={12} />
            </a>
          </div>
          <iframe
            title={`Production ${spec.title}`}
            src={shown}
            sandbox="allow-scripts allow-same-origin allow-popups"
            referrerPolicy="no-referrer"
            className="h-[560px] w-full rounded-xl border-0 bg-white"
          />
          <p className="mt-2 px-1 text-[11px] text-[var(--bz-faint)]">
            Si le site refuse l'aperçu intégré, utilise « Ouvrir ».
          </p>
        </div>
      )}
    </div>
  );
}
