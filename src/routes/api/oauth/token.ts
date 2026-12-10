import { createFileRoute } from "@tanstack/react-router";
import { tokenError } from "@/lib/agent-oauth";

// OAuth 2.1 token endpoint: authorization_code + PKCE (S256), public clients.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};
const noStore = { ...cors, "cache-control": "no-store", pragma: "no-cache" };

export const Route = createFileRoute("/api/oauth/token")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        const raw = await request.text();
        let p: Record<string, string> = {};
        if ((request.headers.get("content-type") ?? "").includes("application/json")) {
          try {
            p = JSON.parse(raw) as Record<string, string>;
          } catch {
            /* empty */
          }
        } else {
          p = Object.fromEntries(new URLSearchParams(raw));
        }
        if (p["grant_type"] !== "authorization_code") {
          return Response.json(
            { error: "unsupported_grant_type" },
            { status: 400, headers: noStore },
          );
        }
        const { callRpc } = await import("@/lib/agent-gateway.server");
        const r = await callRpc("oauth_token", {
          _code: p["code"] ?? "",
          _code_verifier: p["code_verifier"] ?? "",
          _client_id: p["client_id"] ?? "",
          _redirect_uri: p["redirect_uri"] ?? "",
        });
        if (!r.ok) {
          const e = tokenError(r.message);
          return Response.json(e.body, { status: e.status, headers: noStore });
        }
        const d = r.data as Record<string, unknown>;
        return Response.json(
          { access_token: d["access_token"], token_type: "Bearer", scope: d["scope"] },
          { headers: noStore },
        );
      },
    },
  },
});
