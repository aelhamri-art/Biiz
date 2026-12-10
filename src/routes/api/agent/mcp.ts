import { createFileRoute } from "@tanstack/react-router";
import { bearerToken, findAction, mcpTools, TOKEN_PATTERN } from "@/lib/agent-api";
import { publicOrigin, wwwAuthenticate } from "@/lib/agent-oauth";

// Stateless MCP endpoint (JSON-RPC over HTTP POST, Streamable HTTP without sessions).
// Authorization: Bearer biiz_ag_…  — the same agent key and the same gateway as the REST API.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, content-type, mcp-protocol-version, mcp-session-id",
};
type Rpc = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};
const reply = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" },
  });

export const Route = createFileRoute("/api/agent/mcp")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      GET: async () => reply(405, { error: "Utilise POST (MCP Streamable HTTP, sans session)." }),
      POST: async ({ request }) => {
        const token = bearerToken(request.headers.get("authorization"));
        if (!token || !TOKEN_PATTERN.test(token)) {
          return new Response(JSON.stringify({ error: "agent_unauthorized" }), {
            status: 401,
            headers: {
              ...cors,
              "content-type": "application/json",
              "www-authenticate": wwwAuthenticate(publicOrigin(request)),
            },
          });
        }
        let msg: Rpc;
        try {
          msg = JSON.parse(await request.text()) as Rpc;
        } catch {
          return reply(400, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error" },
          });
        }
        const id = msg.id ?? null;
        const ok = (result: unknown) => reply(200, { jsonrpc: "2.0", id, result });
        switch (msg.method) {
          case "initialize":
            return ok({
              protocolVersion:
                typeof msg.params?.["protocolVersion"] === "string"
                  ? msg.params["protocolVersion"]
                  : "2025-06-18",
              capabilities: { tools: { listChanged: false } },
              serverInfo: { name: "biiz-os", version: "1.0.0" },
              instructions:
                "BIIZ OS. Appelle d'abord context. Chaque écriture exige reason, est historisée au nom de l'agent, et ne crée jamais de doublon.",
            });
          case "notifications/initialized":
            return reply(202, null);
          case "ping":
            return ok({});
          case "tools/list":
            return ok({ tools: mcpTools() });
          case "tools/call": {
            const name = String(msg.params?.["name"] ?? "");
            const action = findAction(name);
            if (!action)
              return reply(200, {
                jsonrpc: "2.0",
                id,
                error: { code: -32602, message: `Outil inconnu : ${name}` },
              });
            const args = {
              ...((msg.params?.["arguments"] as Record<string, unknown> | undefined) ?? {}),
            };
            const requestId =
              action.write && typeof args["request_id"] === "string"
                ? (args["request_id"] as string)
                : null;
            delete args["request_id"];
            const { callGateway } = await import("@/lib/agent-gateway.server");
            const r = await callGateway(token, action.name, args, requestId);
            return ok({
              content: [{ type: "text", text: JSON.stringify(r.body, null, 2) }],
              structuredContent: r.body,
              isError: r.status !== 200,
            });
          }
          default:
            return reply(200, {
              jsonrpc: "2.0",
              id,
              error: { code: -32601, message: `Méthode non prise en charge : ${msg.method ?? ""}` },
            });
        }
      },
    },
  },
});
