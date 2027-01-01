import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BizOsApp } from "@/components/bizos/bizos-app";
import { demoBackend } from "@/components/bizos/backend";

// Public sandbox. Fictional rows held in memory, lost on reload, never sent to the database.
export const Route = createFileRoute("/os_/demo")({
  ssr: false,
  head: () => ({
    meta: [{ title: "AXIUM HQ — Démonstration" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: DemoRoute,
});

function DemoRoute() {
  const backend = useMemo(() => demoBackend(), []);
  return (
    <BizOsApp
      backend={backend}
      banner={
        <div
          role="note"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--bz-amber)]/30 bg-[var(--bz-amber)]/[.07] px-4 py-2.5 text-sm text-[#ffd9a0]"
        >
          <span>
            <b className="font-semibold">Démonstration</b> · entreprises et données fictives,
            gardées dans ce navigateur le temps de la visite. Rien n'est enregistré.
          </span>
          <Link to="/auth" className="underline underline-offset-4">
            Se connecter pour piloter ses vraies données
          </Link>
        </div>
      }
    />
  );
}
