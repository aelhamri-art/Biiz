import { useCallback } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { TodayApp } from "@/components/biiz/today-app";
import { parisToday } from "@/lib/maximus";
import { demoTodayRows } from "@/components/biiz/demo-rows";

// Public preview with fictional rows held in memory. Maximus stays off: an AI commenting
// invented data would present a simulation as a working feature.
export const Route = createFileRoute("/aujourdhui_/demo")({
  ssr: false,
  head: () => ({
    meta: [{ title: "BIIZ — Démonstration" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: DemoToday,
});

function DemoToday() {
  const day = parisToday();
  const load = useCallback(async () => demoTodayRows(day), [day]);
  return (
    <TodayApp
      userId="demo-me"
      day={day}
      load={load}
      ask={async () => {
        throw new Error("Maximus ne lit que de vraies données.");
      }}
      maximusDisabled="Démonstration : Maximus ne commente jamais des données fictives. Connecte-toi pour qu'il lise tes vrais espaces."
      banner={
        <div
          role="note"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--bz-amber)]/30 bg-[var(--bz-amber)]/[.07] px-4 py-2.5 text-sm text-[#ffd9a0]"
        >
          <span>
            <b className="font-semibold">Démonstration</b> · données fictives, rien n'est
            enregistré.
          </span>
          <Link to="/auth" className="underline underline-offset-4">
            Se connecter
          </Link>
        </div>
      }
    />
  );
}
