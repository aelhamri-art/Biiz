import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { askOs } from "@/lib/os-assistant.functions";
import { loukasPlan, loukasPrototype } from "@/lib/loukas.functions";
import { BizOsApp } from "@/components/bizos/bizos-app";
import { liveBackend } from "@/components/bizos/backend";
import { MaximusOrb } from "@/components/biiz/maximus-orb";

// BizOS: same os_* tables, RLS and transition rules as the console (/os/console). Only the experience changes.
export const Route = createFileRoute("/_authenticated/os")({
  head: () => ({
    meta: [{ title: "AXIUM HQ — Direction générale" }, { name: "robots", content: "noindex,nofollow" }],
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
    <>
      <BizOsApp
        backend={backend}
        consoleHref="/os/console"
        homeHref="/aujourdhui"
        advisor={(orgId, question) => askOs({ data: { orgId, question, consent: true } })}
        loukas={{
          plan: (data) => loukasPlan({ data }),
          prototype: (data) => loukasPrototype({ data }),
        }}
      />
      <MaximusOrb userId={user.id} />
    </>
  );
}
