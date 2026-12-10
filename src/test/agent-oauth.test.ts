import { describe, expect, it } from "vitest";
import {
  authorizationServerMetadata,
  parseAuthorize,
  protectedResourceMetadata,
  publicOrigin,
  redirectAllowed,
  redirectWith,
  tokenError,
  wwwAuthenticate,
} from "@/lib/agent-oauth";

const CH = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe("oauth metadata", () => {
  it("points ChatGPT and Claude to the MCP resource and BIIZ as authorization server", () => {
    const pr = protectedResourceMetadata("https://biiz.fr");
    expect(pr.resource).toBe("https://biiz.fr/api/agent/mcp");
    expect(pr.authorization_servers).toEqual(["https://biiz.fr"]);
    const as = authorizationServerMetadata("https://biiz.fr");
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(as.registration_endpoint).toBe("https://biiz.fr/api/oauth/register");
    expect(wwwAuthenticate("https://biiz.fr")).toBe(
      'Bearer resource_metadata="https://biiz.fr/.well-known/oauth-protected-resource/api/agent/mcp"',
    );
  });
  it("uses forwarded host behind the hosting proxy", () => {
    const r = new Request("http://internal:3000/x", {
      headers: { "x-forwarded-host": "biiz.fr", "x-forwarded-proto": "https" },
    });
    expect(publicOrigin(r)).toBe("https://biiz.fr");
    expect(
      publicOrigin(
        new Request("https://biiz.fr/x", { headers: { "x-forwarded-host": "evil/path" } }),
      ),
    ).toBe("https://biiz.fr");
  });
});

describe("authorize request", () => {
  const base = {
    response_type: "code",
    client_id: "biiz_oc_1",
    redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
    code_challenge: CH,
    code_challenge_method: "S256",
    state: "s1",
  };
  it("accepts a ChatGPT or Claude PKCE request", () => {
    expect("req" in parseAuthorize(base)).toBe(true);
    expect(
      "req" in parseAuthorize({ ...base, redirect_uri: "https://claude.ai/api/mcp/auth_callback" }),
    ).toBe(true);
  });
  it("refuses plain PKCE, foreign redirects and other response types", () => {
    expect(parseAuthorize({ ...base, code_challenge_method: "plain" })).toEqual({
      error: "invalid_request",
    });
    expect(parseAuthorize({ ...base, redirect_uri: "https://evil.example/cb" })).toEqual({
      error: "invalid_request",
    });
    expect(parseAuthorize({ ...base, redirect_uri: "https://chatgpt.com.evil.io/cb" })).toEqual({
      error: "invalid_request",
    });
    expect(parseAuthorize({ ...base, response_type: "token" })).toEqual({
      error: "unsupported_response_type",
    });
  });
  it("redirect allowlist mirrors the database rule", () => {
    expect(redirectAllowed("http://localhost:6274/oauth/callback")).toBe(true);
    expect(redirectAllowed("http://chatgpt.com/cb")).toBe(false);
    expect(redirectAllowed("https://claude.ai/cb#frag")).toBe(false);
  });
  it("builds the redirect with code and state", () => {
    expect(
      redirectWith("https://claude.ai/api/mcp/auth_callback", {
        code: "abc",
        state: "x y",
        iss: null,
      }),
    ).toBe("https://claude.ai/api/mcp/auth_callback?code=abc&state=x+y");
  });
  it("maps token errors to RFC 6749 codes", () => {
    expect(tokenError("invalid_grant")).toMatchObject({
      status: 400,
      body: { error: "invalid_grant" },
    });
    expect(tokenError("permission denied").body.error).toBe("invalid_request");
  });
});
