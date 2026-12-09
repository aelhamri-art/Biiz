import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { askOs } from "@/lib/os-assistant.functions";
import { BizOsApp } from "@/components/bizos/bizos-app";
import { liveBackend } from "@/components/bizos/backend";

// BizOS next: same os_* tables, same RLS, same rules as /os. Only the experience changes.
export const Route = createFileRoute("/_authenticated/os_/next")({
  head: () => ({
    meta: [{ title: "BizOS — Tour de contrôle" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: BizOsRoute,
});

function BizOsRoute() {
  const { user } = Route.useRouteContext();
  const backend = useMemo(
    () => liveBackend(supabase as unknown as SupabaseClient, user.id),
    [user.id],
  );
  return (
    <BizOsApp
      backend={backend}
      consoleHref="/os"
      advisor={(orgId, question) => askOs({ data: { orgId, question, consent: true } })}
    />
  );
}
