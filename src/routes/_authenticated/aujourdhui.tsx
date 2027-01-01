import { useCallback } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { TodayApp } from "@/components/biiz/today-app";
import { loadTodayRows } from "@/lib/today-data";
import { askMaximus } from "@/lib/maximus.functions";
import { parisToday } from "@/lib/maximus";
import type { CompanyActions } from "@/components/biiz/companies-board";

// Companies RPCs (migration 0017). Untyped until the generated types include them.
type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc)(fn, args);
const RPC_ERRORS: Record<string, string> = {
  invalid_name: "Le nom doit faire entre 1 et 80 caractères.",
  not_space_owner: "Seul le propriétaire d'un espace peut le ranger.",
  not_company_owner: "Seul le propriétaire de l'entreprise peut y ranger un espace.",
};
const fail = (e: { message: string }) =>
  new Error(
    Object.entries(RPC_ERRORS).find(([k]) => e.message.includes(k))?.[1] ??
      "Action impossible pour le moment.",
  );
const companyActions: CompanyActions = {
  async createCompany(name, spaces) {
    const { data, error } = await rpc("biiz_create_company", { _name: name, _spaces: spaces });
    if (error) throw fail(error);
    return String(data);
  },
  async link(companyId, kind, spaceId) {
    const { error } = await rpc("biiz_link_space", {
      _company: companyId,
      _kind: kind,
      _space: spaceId,
    });
    if (error) throw fail(error);
  },
};

// BIIZ home: one place for what matters today across every space the person belongs to.
export const Route = createFileRoute("/_authenticated/aujourdhui")({
  head: () => ({
    meta: [{ title: "AXIUM HQ — Aujourd'hui" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: TodayRoute,
});

function TodayRoute() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const day = parisToday();
  const load = useCallback(
    () => loadTodayRows(supabase as unknown as SupabaseClient, user.id, day),
    [user.id, day],
  );
  return (
    <TodayApp
      userId={user.id}
      day={day}
      load={load}
      ask={(input) => askMaximus({ data: input })}
      actions={companyActions}
      onSignOut={async () => {
        await supabase.auth.signOut();
        void navigate({ to: "/auth" });
      }}
    />
  );
}
