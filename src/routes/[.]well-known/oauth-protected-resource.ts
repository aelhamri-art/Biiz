import { createFileRoute } from "@tanstack/react-router";
import { protectedResourceMetadata, publicOrigin } from "@/lib/agent-oauth";

// RFC 9728 protected resource metadata for the BIIZ MCP server.
export const Route = createFileRoute("/.well-known/oauth-protected-resource")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        Response.json(protectedResourceMetadata(publicOrigin(request)), {
          headers: { "access-control-allow-origin": "*" },
        }),
    },
  },
});
