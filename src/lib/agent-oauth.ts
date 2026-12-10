// OAuth 2.1 metadata for the BIIZ MCP server (ChatGPT apps/plugins, Claude connectors).
// Pure: documents depend only on the public origin. The tokens issued are 0019 agent tokens.
import { AGENT_SCOPES } from "@/lib/agent-api";

export const MCP_PATH = "/api/agent/mcp";
export const DEFAULT_CONNECTOR_SCOPES = [
  "read",
  "missions",
  "plan",
  "decisions",
  "reports",
] as const;

/** Public origin, honouring the hosting proxy's forwarded headers. */
export function publicOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host))
    return `${proto === "http" ? "http" : "https"}://${host}`;
  return url.origin;
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    scopes_supported: [...AGENT_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "BIIZ OS",
    resource_documentation: `${origin}/os`,
  };
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [...AGENT_SCOPES],
    service_documentation: `${origin}/os`,
  };
}

export function wwwAuthenticate(origin: string): string {
  return `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}"`;
}

/** Mirrors os_private.oauth_redirect_ok: the consent page refuses anything else before calling the DB. */
export function redirectAllowed(u: string): boolean {
  if (!u || u.length > 500 || /[\s#]/.test(u)) return false;
  return (
    /^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai|claude\.com)\//.test(u) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\//.test(u)
  );
}

export type AuthorizeRequest = {
  response_type: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  state: string | null;
  resource: string | null;
  scope: string | null;
};

/** Validates the /oauth/authorize query; returns an error code (RFC 6749) or the request. */
export function parseAuthorize(
  q: Record<string, unknown>,
): { error: string } | { req: AuthorizeRequest } {
  const s = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const req: AuthorizeRequest = {
    response_type: s("response_type"),
    client_id: s("client_id"),
    redirect_uri: s("redirect_uri"),
    code_challenge: s("code_challenge"),
    code_challenge_method: s("code_challenge_method") || "plain",
    state: s("state") || null,
    resource: s("resource") || null,
    scope: s("scope") || null,
  };
  if (!req.client_id || !redirectAllowed(req.redirect_uri)) return { error: "invalid_request" };
  if (req.response_type !== "code") return { error: "unsupported_response_type" };
  if (req.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(req.code_challenge))
    return { error: "invalid_request" };
  return { req };
}

export function redirectWith(redirectUri: string, params: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== null) u.searchParams.set(k, v);
  return u.toString();
}

/** Maps a DB error message to an RFC 6749 token error. */
export function tokenError(message: string): {
  status: number;
  body: { error: string; error_description: string };
} {
  const code =
    /^(invalid_grant|invalid_client|invalid_redirect_uri|temporarily_unavailable)/.exec(
      message,
    )?.[1] ?? "invalid_request";
  const error = code === "invalid_redirect_uri" ? "invalid_redirect_uri" : code;
  return {
    status: code === "temporarily_unavailable" ? 503 : 400,
    body: { error, error_description: message.slice(0, 200) },
  };
}
