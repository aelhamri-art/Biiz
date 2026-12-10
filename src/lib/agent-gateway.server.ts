import { callAgentGateway } from "@/lib/agent-api";

/** Gateway config: the public URL and publishable key only. No service-role secret is used. */
export function gatewayConfig() {
  const url = import.meta.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"];
  const key =
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("supabase_not_configured");
  return { url, key, fetch: globalThis.fetch.bind(globalThis) };
}

export function callGateway(
  token: string,
  action: string,
  args: Record<string, unknown>,
  requestId: string | null,
) {
  return callAgentGateway(gatewayConfig(), token, action, args, requestId);
}

/** Calls a public RPC with the publishable key; returns the parsed body or the PostgREST error message. */
export async function callRpc(
  name: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; data: unknown } | { ok: false; message: string }> {
  const c = gatewayConfig();
  const res = await c.fetch(`${c.url.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: c.key,
      ...(c.key.startsWith("sb_") ? {} : { authorization: `Bearer ${c.key}` }),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* keep null */
  }
  if (res.ok) return { ok: true, data: parsed };
  const message =
    parsed && typeof parsed === "object" && "message" in parsed
      ? String((parsed as Record<string, unknown>)["message"])
      : `error ${res.status}`;
  return { ok: false, message };
}
