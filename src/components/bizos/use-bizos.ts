import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Backend, MissionInput, TriageAction } from "./backend";
import type { InboxItem, ProjectProfile } from "@/lib/bizos";
import type { Mission, MissionStatus } from "@/lib/os";

export const PORTFOLIO = "__portfolio__";

export function useBizOs(backend: Backend) {
  const qc = useQueryClient();
  const scope = backend.mode + ":" + backend.userId;
  const orgs = useQuery({ queryKey: ["bizos-orgs", scope], queryFn: () => backend.listOrgs() });
  const [selected, setSelected] = useState<string>("");
  const org =
    selected === PORTFOLIO
      ? undefined
      : (orgs.data?.find((o) => o.id === selected) ?? orgs.data?.[0]);
  const snapshot = useQuery({
    queryKey: ["bizos-snapshot", scope, org?.id],
    enabled: !!org,
    queryFn: () => backend.load(org!),
  });
  const multi = (orgs.data?.length ?? 0) > 1;
  const portfolio = useQuery({
    queryKey: ["bizos-portfolio", scope],
    enabled: multi && selected === PORTFOLIO,
    queryFn: () => backend.portfolio(),
  });

  const refresh = useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["bizos-snapshot", scope] }),
      qc.invalidateQueries({ queryKey: ["bizos-portfolio", scope] }),
    ]);
  }, [qc, scope]);

  // Keep the tower live: refetch when the tab regains focus.
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [refresh]);

  const actions = useMemo(() => {
    const run =
      <A extends unknown[]>(fn: (...a: A) => Promise<void>) =>
      async (...a: A) => {
        await fn(...a);
        await refresh();
      };
    const orgId = () => {
      if (!org) throw new Error("Choisis d'abord une activité.");
      return org.id;
    };
    return {
      capture: run((body: string) => backend.capture(orgId(), body)),
      transition: run(
        (m: Mission, to: MissionStatus, evidence: string, blocker: string, steps: number[]) =>
          backend.transition(m, to, evidence, blocker, steps),
      ),
      createMission: run((input: MissionInput) => backend.createMission(orgId(), input)),
      createGoal: run((title: string, metric: string, due: string | null) =>
        backend.createGoal(orgId(), title, metric, due),
      ),
      createProject: run(
        (title: string, outcome: string, goal: string | null, due: string | null, profile?: ProjectProfile) =>
          backend.createProject(orgId(), title, outcome, goal, due, profile),
      ),
      recordDecision: run((title: string, rationale: string) =>
        backend.recordDecision(orgId(), title, rationale),
      ),
      triage: run((item: InboxItem, action: TriageAction) => backend.triage(item, action)),
      createOrg: async (name: string) => {
        await backend.createOrg(name);
        await qc.invalidateQueries({ queryKey: ["bizos-orgs", scope] });
      },
    };
  }, [backend, org, refresh, qc, scope]);

  return {
    orgs,
    org,
    selected: selected || org?.id || "",
    select: setSelected,
    snapshot,
    portfolio,
    multi,
    refresh,
    actions,
  };
}
export type BizOs = ReturnType<typeof useBizOs>;
