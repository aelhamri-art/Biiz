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
