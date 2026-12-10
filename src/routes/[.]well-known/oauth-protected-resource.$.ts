import { createFileRoute } from "@tanstack/react-router";
import { protectedResourceMetadata, publicOrigin } from "@/lib/agent-oauth";

// Path-suffixed variant (/.well-known/oauth-protected-resource/api/agent/mcp).
export const Route = createFileRoute("/.well-known/oauth-protected-resource/$")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        Response.json(protectedResourceMetadata(publicOrigin(request)), {
          headers: { "access-control-allow-origin": "*" },
        }),
    },
  },
});
