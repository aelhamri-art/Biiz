import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("keeps HADAL public and the cockpit under its authenticated layout", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/hadal-marketing").map((match) => match.routeId)).toEqual(["__root__", "/hadal-marketing"]);
    expect(router.matchRoutes("/app").map((match) => match.routeId)).toEqual(["__root__", "/_authenticated", "/_authenticated/app"]);
  });

  it("protects OS and preserves Sales and Data routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const path of ["/os","/sales","/data"]) {
      expect(router.matchRoutes(path).map(m => m.routeId)).toEqual(["__root__","/_authenticated","/_authenticated"+path]);
    }
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
