import { createFileRoute } from "@tanstack/react-router";

// RFC 7591 dynamic client registration (public clients, allowlisted redirect hosts).
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};

export const Route = createFileRoute("/api/oauth/register")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse(await request.text()) as Record<string, unknown>;
        } catch {
          /* empty */
        }
        const uris = Array.isArray(body["redirect_uris"])
          ? (body["redirect_uris"] as unknown[]).filter((u): u is string => typeof u === "string")
          : [];
        const name =
          typeof body["client_name"] === "string"
            ? (body["client_name"] as string)
            : "Connecteur IA";
        const { callRpc } = await import("@/lib/agent-gateway.server");
        const r = await callRpc("oauth_register", { _client_name: name, _redirect_uris: uris });
        if (!r.ok) {
          const error = r.message.startsWith("invalid_redirect_uri")
            ? "invalid_redirect_uri"
            : r.message.startsWith("temporarily_unavailable")
              ? "temporarily_unavailable"
              : "invalid_client_metadata";
          return Response.json(
            {
              error,
              error_description:
                "Hôtes de redirection autorisés : chatgpt.com, chat.openai.com, claude.ai, claude.com, localhost.",
            },
            { status: 400, headers: cors },
          );
        }
        return Response.json(
          {
            ...(r.data as Record<string, unknown>),
            client_id_issued_at: Math.floor(Date.now() / 1000),
          },
          { status: 201, headers: cors },
        );
      },
    },
  },
});
