import { createFileRoute } from "@tanstack/react-router";
import { bearerToken, findAction, openApiDocument, TOKEN_PATTERN } from "@/lib/agent-api";

// POST /api/agent/v1/<action>  Authorization: Bearer biiz_ag_…  body = action arguments (JSON)
// GET  /api/agent/v1/openapi.json  OpenAPI 3.1 document for ChatGPT GPT Actions.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, idempotency-key",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

export const Route = createFileRoute("/api/agent/v1/$action")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      GET: async ({ request, params }) => {
        if (params.action !== "openapi.json")
          return json(405, { ok: false, error: "method_not_allowed", message: "Utilise POST." });
        return json(200, openApiDocument(new URL(request.url).origin));
      },
      POST: async ({ request, params }) => {
        const action = findAction(params.action);
        if (!action)
          return json(404, { ok: false, error: "unknown_action", message: params.action });
        const token = bearerToken(request.headers.get("authorization"));
        if (!token || !TOKEN_PATTERN.test(token))
          return json(401, {
            ok: false,
            error: "agent_unauthorized",
            message: "Clé agent manquante ou invalide.",
          });
        const raw = await request.text();
        if (raw.length > 64_000)
          return json(413, { ok: false, error: "payload_too_large", message: "64 Ko maximum." });
        let args: Record<string, unknown> = {};
        if (raw.trim()) {
          try {
            const parsed: unknown = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
            args = parsed as Record<string, unknown>;
          } catch {
            return json(422, {
              ok: false,
              error: "invalid_args",
              message: "Le corps doit être un objet JSON.",
            });
          }
        }
        const fromBody =
          typeof args["request_id"] === "string" ? (args["request_id"] as string) : null;
        delete args["request_id"];
        const requestId = action.write
          ? (request.headers.get("idempotency-key") ?? fromBody)
          : null;
        const { callGateway } = await import("@/lib/agent-gateway.server");
        const r = await callGateway(token, action.name, args, requestId);
        return json(r.status, r.body);
      },
    },
  },
});
