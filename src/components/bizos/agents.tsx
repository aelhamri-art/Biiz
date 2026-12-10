// Agents IA (Piloter, owner only): give an AI agent its own identity and key, watch what it writes,
// revoke it in one click. The key is shown once; BIIZ only keeps its fingerprint.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Copy, KeyRound, Plus, RotateCcw, ShieldOff } from "lucide-react";
import type { Snapshot } from "@/lib/bizos";
import { AGENT_SCOPES, SCOPE_LABELS, type AgentScope } from "@/lib/agent-api";
import type { AgentRow, AgentSecret, Backend } from "./backend";
import { ErrorLine, Modal, errorText } from "./primitives";

const DEFAULT_SCOPES: AgentScope[] = ["read", "missions", "plan", "decisions", "reports"];

const ACTION_LABEL: Record<string, string> = {
  create_mission: "Mission créée",
  update_mission: "Mission modifiée",
  set_mission_status: "Statut changé",
  create_project: "Projet créé",
  update_project: "Projet modifié",
  create_goal: "Objectif créé",
  update_goal: "Objectif modifié",
  create_sop: "Procédure publiée",
  record_decision: "Décision enregistrée",
  capture: "Idée capturée",
  upsert_report: "Rapport DG",
  invite_member: "Invitation",
};

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Europe/Paris",
      }).format(new Date(iso))
    : "jamais";

function diff(before: unknown, after: unknown): string[] {
  if (!after || typeof after !== "object") return [];
  const b = (before && typeof before === "object" ? before : {}) as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const keys = [
    "title",
    "priority",
    "status",
    "due_on",
    "expected",
    "outcome",
    "metric",
    "assignee_id",
    "project_id",
  ];
  return keys
    .filter((k) => k in a && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) =>
      before
        ? `${k} : ${String(b[k] ?? "—")} → ${String(a[k] ?? "—")}`
        : `${k} : ${String(a[k] ?? "—")}`,
    )
    .slice(0, 4);
}

export function AgentsPanel({ s, backend }: { s: Snapshot; backend: Backend }) {
  const qc = useQueryClient();
  const key = ["agents", backend.mode, s.org.id];
  const agents = useQuery({
    queryKey: key,
    queryFn: () => backend.listAgents(s.org.id),
    retry: false,
  });
  const journal = useQuery({
    queryKey: [...key, "journal"],
    queryFn: () => backend.agentJournal(s.org.id, 60),
    retry: false,
    enabled: agents.isSuccess,
  });
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<AgentSecret | null>(null);
  const [error, setError] = useState("");
  const reload = () => qc.invalidateQueries({ queryKey: key });
  const origin = typeof window === "undefined" ? "https://biiz.fr" : window.location.origin;
  const names = new Map((agents.data ?? []).map((a) => [a.id, a.name]));

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (agents.isError && errorText(agents.error) === "agents_missing")
    return (
      <Shell>
        <div className="bz-panel p-8 text-center text-sm text-[var(--bz-mute)]">
          Les agents IA ne sont pas encore installés dans la base (migration 0019).
        </div>
      </Shell>
    );

  return (
    <Shell
      action={
        <button type="button" className="bz-btn bz-btn-primary" onClick={() => setCreating(true)}>
          <Plus size={15} />
          Nouvel agent
        </button>
      }
    >
      <ErrorLine error={error} />
      {agents.isLoading ? (
        <div className="bz-panel h-40 animate-pulse" />
      ) : agents.isError ? (
        <ErrorLine error={errorText(agents.error)} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ul className="space-y-3" aria-label="Agents">
            {(agents.data ?? []).length === 0 && (
              <li className="bz-panel p-6 text-sm text-[var(--bz-mute)]">
                Aucun agent. Connecte ChatGPT ou Claude avec le connecteur MCP {origin}
                /api/agent/mcp, ou crée une clé pour un script : l'agent agira sous sa propre
                identité, jamais la tienne.
              </li>
            )}
            {(agents.data ?? []).map((a) => (
              <AgentCard
                key={a.id}
                a={a}
                onRotate={() => act(async () => setSecret(await backend.rotateAgent(a.id)))}
                onRevoke={() => {
                  if (
                    window.confirm(
                      `Révoquer ${a.name} ? Sa clé cessera de fonctionner immédiatement.`,
                    )
                  )
                    void act(() => backend.revokeAgent(a.id));
                }}
              />
            ))}
          </ul>
          <section className="bz-panel p-4" aria-label="Journal des agents">
            <p className="bz-eyebrow mb-3">Journal — chaque écriture, avec sa raison</p>
            {journal.isLoading ? (
              <div className="h-32 animate-pulse rounded-xl bg-white/5" />
            ) : (journal.data ?? []).length === 0 ? (
              <p className="text-sm text-[var(--bz-mute)]">
                Aucune écriture d'agent pour l'instant.
              </p>
            ) : (
              <ol className="space-y-3">
                {(journal.data ?? []).map((j) => (
                  <li key={j.id} className="border-l-2 border-[var(--bz-iris)] pl-3">
                    <p className="text-sm">
                      <span className="font-medium">{ACTION_LABEL[j.action] ?? j.action}</span>
                      <span className="text-[var(--bz-mute)]">
                        {" "}
                        · {names.get(j.agent_id) ?? "agent"} · {when(j.created_at)}
                      </span>
                    </p>
                    {j.reason && (
                      <p className="mt-0.5 text-xs text-[var(--bz-mute)]">« {j.reason} »</p>
                    )}
                    {diff(j.before, j.after).map((line) => (
                      <p
                        key={line}
                        className="truncate font-mono text-[11px] text-[var(--bz-faint)]"
                      >
                        {line}
                      </p>
                    ))}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
      <CreateAgent
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (name, scopes, expires) => {
          const created = await backend.createAgent(s.org.id, name, scopes, expires);
          setCreating(false);
          setSecret(created);
          await reload();
        }}
      />
      <SecretModal secret={secret} demo={backend.mode === "demo"} onClose={() => setSecret(null)} />
    </Shell>
  );
}

function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="bz-rise space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl border border-[var(--bz-line)] bg-[var(--bz-panel)]">
            <Bot size={20} className="text-[var(--bz-iris)]" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Agents IA</h1>
            <p className="text-sm text-[var(--bz-mute)]">
              Ta DG IA pilote BIIZ avec sa propre identité. Tout est journalisé, tout est révocable.
            </p>
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function AgentCard({
  a,
  onRotate,
  onRevoke,
}: {
  a: AgentRow;
  onRotate: () => void;
  onRevoke: () => void;
}) {
  const expired = !!a.expires_at && new Date(a.expires_at) <= new Date();
  const active = !a.revoked_at && !expired;
  return (
    <li className={"bz-panel p-4 " + (active ? "" : "opacity-60")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium">
            <span
              className={
                "size-2 rounded-full " + (active ? "bg-[var(--bz-signal)]" : "bg-[var(--bz-faint)]")
              }
            />
            <span className="truncate">{a.name}</span>
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--bz-faint)]">
            biiz_ag_{a.token_prefix}_••••
          </p>
          <p className="mt-1 text-xs text-[var(--bz-mute)]">
            {a.revoked_at
              ? `Révoqué le ${when(a.revoked_at)}`
              : expired
                ? "Expiré"
                : `Dernière action : ${when(a.last_used_at)}`}
          </p>
        </div>
        {active && (
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              className="bz-btn"
              onClick={onRotate}
              title="Nouvelle clé (l'ancienne cesse de fonctionner)"
            >
              <RotateCcw size={14} />
              <span className="sr-only sm:not-sr-only">Nouvelle clé</span>
            </button>
            <button type="button" className="bz-btn" onClick={onRevoke} title="Révoquer">
              <ShieldOff size={14} />
              <span className="sr-only sm:not-sr-only">Révoquer</span>
            </button>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {a.scopes.map((sc) => (
          <span
            key={sc}
            className="rounded-full border border-[var(--bz-line)] px-2 py-0.5 text-[11px] text-[var(--bz-mute)]"
            title={SCOPE_LABELS[sc as AgentScope]}
          >
            {sc}
          </span>
        ))}
      </div>
    </li>
  );
}

function CreateAgent({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreate: (name: string, scopes: string[], expires: string | null) => Promise<void>;
}) {
  const [name, setName] = useState("DG IA — ChatGPT");
  const [scopes, setScopes] = useState<AgentScope[]>(DEFAULT_SCOPES);
  const [days, setDays] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggle = (sc: AgentScope) =>
    sc === "read"
      ? undefined
      : setScopes((cur) => (cur.includes(sc) ? cur.filter((x) => x !== sc) : [...cur, sc]));
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Nouvel agent">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const n = Number(days);
            await onCreate(
              name.trim(),
              scopes,
              n > 0 ? new Date(Date.now() + n * 86_400_000).toISOString() : null,
            );
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm">
          Nom
          <input
            className="bz-field mt-1 w-full"
            value={name}
            maxLength={80}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-sm">Ce qu'il peut faire</legend>
          {AGENT_SCOPES.map((sc) => (
            <label key={sc} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={scopes.includes(sc)}
                disabled={sc === "read"}
                onChange={() => toggle(sc)}
              />
              <span>
                {SCOPE_LABELS[sc]}
                {sc === "validate" && (
                  <span className="text-[var(--bz-mute)]">
                    {" "}
                    — déconseillé : garde la validation humaine
                  </span>
                )}
                {sc === "team" && <span className="text-[var(--bz-mute)]"> — déconseillé</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <label className="block text-sm">
          Expiration
          <select
            className="bz-field mt-1 w-full"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          >
            <option value="0">Jamais (révocable à tout moment)</option>
            <option value="30">30 jours</option>
            <option value="90">90 jours</option>
            <option value="365">1 an</option>
          </select>
        </label>
        <ErrorLine error={error} />
        <button
          type="submit"
          className="bz-btn bz-btn-primary w-full justify-center"
          disabled={busy || !name.trim()}
        >
          <KeyRound size={15} />
          {busy ? "Création…" : "Créer l'agent et sa clé"}
        </button>
      </form>
    </Modal>
  );
}

function SecretModal({
  secret,
  demo,
  onClose,
}: {
  secret: AgentSecret | null;
  demo: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const origin = typeof window === "undefined" ? "https://biiz.fr" : window.location.origin;
  return (
    <Modal
      open={!!secret}
      onOpenChange={(o) => (o ? undefined : (setCopied(false), onClose()))}
      title="Clé de l'agent"
    >
      <div className="space-y-4 text-sm">
        <p className="text-[var(--bz-coral)]">
          {demo
            ? "Démonstration : cette clé est fictive et ne fonctionne nulle part."
            : "Affichée une seule fois. BIIZ n'en garde que l'empreinte. Ne la colle jamais dans une conversation."}
        </p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-xl bg-black/40 p-3 font-mono text-xs">
            {secret?.token}
          </code>
          <button
            type="button"
            className="bz-btn"
            onClick={async () => {
              await navigator.clipboard.writeText(secret?.token ?? "");
              setCopied(true);
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copiée" : "Copier"}
          </button>
        </div>
        <p className="text-[var(--bz-mute)]">
          Cette clé sert aux agents qui acceptent un en-tête « Authorization: Bearer » (Claude Code,
          scripts, automatisations) sur{" "}
          <code className="font-mono text-xs">{origin}/api/agent/mcp</code> ou{" "}
          <code className="font-mono text-xs">{origin}/api/agent/v1/openapi.json</code>.
        </p>
        <p className="text-[var(--bz-mute)]">
          ChatGPT et Claude (claude.ai) n'ont pas besoin de clé : ajoute un connecteur MCP avec
          l'adresse <code className="font-mono text-xs">{origin}/api/agent/mcp</code>, puis
          autorise-le sur la page BIIZ qui s'ouvre. Il apparaîtra ici automatiquement.
        </p>
      </div>
    </Modal>
  );
}
