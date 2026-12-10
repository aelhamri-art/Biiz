import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Bot, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AGENT_SCOPES, SCOPE_LABELS, type AgentScope } from "@/lib/agent-api";
import { DEFAULT_CONNECTOR_SCOPES, parseAuthorize, redirectWith } from "@/lib/agent-oauth";

// OAuth consent for an AI connector (ChatGPT, Claude). Only the owner of an organization can approve;
// approval becomes an agent with its own identity, visible and revocable in Piloter → Agents IA.
export const Route = createFileRoute("/_authenticated/oauth/authorize")({
  validateSearch: (s: Record<string, unknown>) => s,
  head: () => ({
    meta: [
      { title: "Connecter un agent IA — BIIZ" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Consent,
});

type Org = { id: string; name: string };
const db = supabase as unknown as SupabaseClient;

function Consent() {
  const { user } = Route.useRouteContext();
  const parsed = parseAuthorize(Route.useSearch());
  const [client, setClient] = useState<
    { client_name: string; redirect_uris: string[] } | null | undefined
  >(undefined);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [org, setOrg] = useState("");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<AgentScope[]>([...DEFAULT_CONNECTOR_SCOPES]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const req = "req" in parsed ? parsed.req : null;

  useEffect(() => {
    if (!req) return;
    void (async () => {
      const [c, o] = await Promise.all([
        db.rpc("oauth_client", { _client_id: req.client_id }),
        db.from("os_orgs").select("id, name").eq("owner_id", user.id).order("created_at"),
      ]);
      const info = (c.data ?? null) as { client_name: string; redirect_uris: string[] } | null;
      setClient(info && info.redirect_uris.includes(req.redirect_uri) ? info : null);
      setName(info ? `DG IA — ${info.client_name}`.slice(0, 80) : "");
      const list = (o.data ?? []) as Org[];
      setOrgs(list);
      setOrg(list[0]?.id ?? "");
    })();
  }, [req?.client_id, req?.redirect_uri, user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!req || client === null)
    return (
      <Frame>
        <p className="text-sm text-[var(--bz-coral)]">
          Demande de connexion invalide (
          {"error" in parsed
            ? parsed.error
            : "connecteur inconnu ou adresse de retour non enregistrée"}
          ). Relance la connexion depuis ChatGPT ou Claude.
        </p>
      </Frame>
    );
  if (client === undefined)
    return (
      <Frame>
        <div className="h-40 animate-pulse rounded-2xl bg-white/5" />
      </Frame>
    );
  const host = new URL(req.redirect_uri).host;

  const deny = () =>
    window.location.assign(
      redirectWith(req.redirect_uri, { error: "access_denied", state: req.state }),
    );
  const approve = async () => {
    setBusy(true);
    setError("");
    const { data, error: e } = await db.rpc("oauth_approve", {
      _client_id: req.client_id,
      _redirect_uri: req.redirect_uri,
      _code_challenge: req.code_challenge,
      _org: org,
      _scopes: scopes,
      _agent_name: name.trim(),
      _resource: req.resource,
    });
    if (e || typeof data !== "string") {
      setBusy(false);
      setError(
        e?.message === "forbidden"
          ? "Seul le propriétaire de l'organisation peut connecter un agent."
          : (e?.message ?? "Connexion impossible."),
      );
      return;
    }
    window.location.assign(
      redirectWith(req.redirect_uri, { code: data, state: req.state, iss: window.location.origin }),
    );
  };

  return (
    <Frame>
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl border border-[var(--bz-line)] bg-[var(--bz-panel)]">
          <Bot size={20} className="text-[var(--bz-iris)]" />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Connecter {client.client_name} à BIIZ
          </h1>
          <p className="text-sm text-[var(--bz-mute)]">Retour vers {host}</p>
        </div>
      </div>
      {orgs.length === 0 ? (
        <p className="text-sm text-[var(--bz-coral)]">
          Tu n'es propriétaire d'aucune organisation Piloter : seul un propriétaire peut connecter
          un agent.
        </p>
      ) : (
        <>
          <label className="block text-sm">
            Organisation
            <select
              className="bz-field mt-1 w-full"
              value={org}
              onChange={(e) => setOrg(e.target.value)}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Nom de l'agent
            <input
              className="bz-field mt-1 w-full"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm">Ce qu'il pourra faire</legend>
            {AGENT_SCOPES.map((sc) => (
              <label key={sc} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={scopes.includes(sc)}
                  disabled={sc === "read"}
                  onChange={() =>
                    setScopes((cur) =>
                      cur.includes(sc) ? cur.filter((x) => x !== sc) : [...cur, sc],
                    )
                  }
                />
                <span>
                  {SCOPE_LABELS[sc]}
                  {(sc === "validate" || sc === "team") && (
                    <span className="text-[var(--bz-mute)]"> — déconseillé</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          <p className="flex gap-2 rounded-xl border border-[var(--bz-line)] p-3 text-xs text-[var(--bz-mute)]">
            <ShieldCheck size={16} className="shrink-0 text-[var(--bz-signal)]" />
            L'agent agit sous sa propre identité, jamais la tienne. Chaque écriture exige une raison
            et apparaît dans Piloter → Agents IA, où tu peux le révoquer à tout moment.
          </p>
          {error && (
            <p role="alert" className="text-sm text-[var(--bz-coral)]">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="bz-btn flex-1 justify-center"
              onClick={deny}
              disabled={busy}
            >
              Refuser
            </button>
            <button
              type="button"
              className="bz-btn bz-btn-primary flex-1 justify-center"
              onClick={() => void approve()}
              disabled={busy || !org || !name.trim()}
            >
              {busy ? "Connexion…" : "Autoriser"}
            </button>
          </div>
        </>
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="bz-scope grid min-h-dvh place-items-center bg-[#07080b] p-4 text-white">
      <section className="bz-panel w-full max-w-md space-y-5 p-6">{children}</section>
    </main>
  );
}
