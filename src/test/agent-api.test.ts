import { describe, expect, it } from "vitest";
import {
  AGENT_ACTIONS,
  REPORT_KINDS,
  bearerToken,
  callAgentGateway,
  findAction,
  mapAgentError,
  mcpTools,
  openApiDocument,
  TOKEN_PATTERN,
} from "@/lib/agent-api";

const TOKEN = "biiz_ag_0123abcd_" + "a".repeat(40);

describe("agent api registry", () => {
  it("every write action requires a reason or carries its own justification", () => {
    for (const a of AGENT_ACTIONS.filter((x) => x.write)) {
      const justified =
        a.required?.includes("reason") ||
        ["record_decision", "capture", "upsert_report"].includes(a.name);
      expect(justified, a.name).toBe(true);
    }
  });
  it("action names are unique and match the gateway set", () => {
    const names = AGENT_ACTIONS.map((a) => a.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("update_mission");
    expect(findAction("drop_table")).toBeUndefined();
  });
  it("keeps daily report slots separate and the legacy default", () => {
    expect(REPORT_KINDS).toEqual(["sync_morning","dg_daily","dg_close"]);
    expect(findAction("upsert_report")?.params.kind).toEqual({ type: "string", enum: [...REPORT_KINDS], default: "dg_daily" });
    expect(findAction("list_reports")?.params.kind).toEqual({ type: "string", enum: [...REPORT_KINDS] });
    expect(mapAgentError("invalid_report_kind").status).toBe(422);
  });
  it("parses bearer tokens strictly", () => {
    expect(bearerToken(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken(null)).toBeNull();
    expect(TOKEN_PATTERN.test(TOKEN)).toBe(true);
    expect(TOKEN_PATTERN.test("biiz_ag_x")).toBe(false);
  });
  it("maps gateway errors to HTTP statuses", () => {
    expect(mapAgentError("agent_unauthorized").status).toBe(401);
    expect(mapAgentError("agent_scope_missing:validate")).toMatchObject({
      status: 403,
      code: "agent_scope_missing",
    });
    expect(mapAgentError("mission_closed: une mission soumise").status).toBe(409);
    expect(mapAgentError("due_change_needs_confirmation: x").status).toBe(409);
    expect(mapAgentError("reason_required: x").status).toBe(422);
    expect(mapAgentError("agent_rate_limited").status).toBe(429);
    expect(mapAgentError("invalid task transition").status).toBe(422);
  });
});

describe("openapi + mcp", () => {
  it("one POST operation per action, bearer security, consequential flag on writes", () => {
    const doc = openApiDocument("https://biiz.fr") as {
      paths: Record<string, { post: Record<string, unknown> }>;
      servers: { url: string }[];
      security: unknown[];
    };
    expect(doc.servers[0]?.url).toBe("https://biiz.fr");
    expect(Object.keys(doc.paths)).toHaveLength(AGENT_ACTIONS.length);
    const upd = doc.paths["/api/agent/v1/update_mission"]?.post;
    expect(upd?.["operationId"]).toBe("update_mission");
    expect(upd?.["x-openai-isConsequential"]).toBe(false);
    expect(doc.paths["/api/agent/v1/context"]?.post["x-openai-isConsequential"]).toBe(false);
    expect(doc.security).toEqual([{ agentKey: [] }]);
    for (const p of Object.values(doc.paths))
      expect(String(p.post["operationId"])).toMatch(/^[a-z_]+$/);
  });
  it("MCP tools mirror the registry with read-only hints", () => {
    const tools = mcpTools() as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name)).toEqual(AGENT_ACTIONS.map((a) => a.name));
    expect(tools.find((t) => t.name === "context")?.annotations.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "create_mission")?.annotations.readOnlyHint).toBe(false);
  });
});

describe("gateway call", () => {
  it("posts to the agent_api RPC with the publishable key only", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ ok: true, action: "context", result: {} }), {
        status: 200,
      });
    }) as unknown as typeof fetch;
    const r = await callAgentGateway(
      { url: "https://x.supabase.co/", key: "sb_publishable_abc", fetch: fake },
      TOKEN,
      "context",
      {},
      null,
    );
    expect(r.status).toBe(200);
    expect(seen!.url).toBe("https://x.supabase.co/rest/v1/rpc/agent_api");
    const headers = seen!.init.headers as Record<string, string>;
    expect(headers["apikey"]).toBe("sb_publishable_abc");
    expect(headers["authorization"]).toBeUndefined();
    expect(JSON.parse(String(seen!.init.body))).toEqual({
      p_token: TOKEN,
      p_action: "context",
      p_args: {},
      p_request_id: null,
    });
  });
  it("turns a PostgREST error into a stable API error", async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({
          code: "P0001",
          message: "mission_closed: une mission soumise ou validée ne se modifie pas",
        }),
        { status: 400 },
      )) as unknown as typeof fetch;
    const r = await callAgentGateway(
      { url: "https://x", key: "eyJ", fetch: fake },
      TOKEN,
      "update_mission",
      { id: "x" },
      "k1",
    );
    expect(r).toEqual({
      status: 409,
      body: {
        ok: false,
        error: "mission_closed",
        message: "mission_closed: une mission soumise ou validée ne se modifie pas",
      },
    });
  });
});
