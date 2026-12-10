import { createFileRoute } from "@tanstack/react-router";
import { authorizationServerMetadata, publicOrigin } from "@/lib/agent-oauth";

// Some clients probe OpenID discovery first; same OAuth metadata (no id_token is issued).
export const Route = createFileRoute("/.well-known/openid-configuration")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        Response.json(authorizationServerMetadata(publicOrigin(request)), {
          headers: { "access-control-allow-origin": "*" },
        }),
    },
  },
});
