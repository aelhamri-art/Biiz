import { createFileRoute } from "@tanstack/react-router";
import { authorizationServerMetadata, publicOrigin } from "@/lib/agent-oauth";

// RFC 8414 authorization server metadata.
export const Route = createFileRoute("/.well-known/oauth-authorization-server")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        Response.json(authorizationServerMetadata(publicOrigin(request)), {
          headers: { "access-control-allow-origin": "*" },
        }),
    },
  },
});
