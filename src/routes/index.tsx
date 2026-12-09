import { useEffect } from "react";
import { ArrowRight, Megaphone, Radar, Target } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { MaximusMark } from "@/components/biiz/maximus";
import { BiizMark } from "@/components/biiz/today-app";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BIIZ — Ton entreprise, en un regard" },
      {
        name: "description",
        content:
          "Vendre, faire connaître, piloter : ce qu'il faut faire aujourd'hui sur toutes tes activités, avec Maximus.",
      },
      { property: "og:title", content: "BIIZ — Ton entreprise, en un regard" },
      {
        property: "og:description",
        content:
          "Vendre, faire connaître, piloter : ce qu'il faut faire aujourd'hui sur toutes tes activités, avec Maximus.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const SPACES = [
  {
    icon: Target,
    name: "Vendre",
    line: "Qui appeler, quoi conclure, ce qui avance dans le pipeline.",
    color: "var(--bz-amber)",
  },
  {
    icon: Megaphone,
    name: "Faire connaître",
    line: "Quoi publier, où, et ce que chaque lien rapporte vraiment.",
    color: "var(--bz-sky)",
  },
  {
    icon: Radar,
    name: "Piloter",
    line: "Objectifs, missions avec preuve, décisions et procédures.",
    color: "var(--bz-signal)",
  },
];

function Index() {
  const navigate = useNavigate();
  // Signed in already: the product starts at "Aujourd'hui", not on a pitch.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/aujourdhui", replace: true });
    });
  }, [navigate]);

  return (
    <div className="bz-scope bizos min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <BiizMark />
          BIIZ
        </span>
        <Link to="/auth" className="bz-btn bz-btn-ghost text-sm">
          Se connecter
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-16 pt-14 md:pt-24">
        <p className="bz-eyebrow">BIIZ · par Axium Studios</p>
        <h1 className="mt-4 max-w-3xl text-[clamp(40px,7vw,76px)] font-semibold leading-[0.98] tracking-[-0.05em]">
          Ton entreprise,
          <br />
          <span className="text-[var(--bz-mute)]">en un regard.</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--bz-mute)]">
          Ce qu'il faut faire aujourd'hui, ce qui bloque, ce qui avance — sur toutes tes activités.
          Moins de temps à organiser, plus de temps à exécuter.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link to="/auth" className="bz-btn bz-btn-primary">
            Ouvrir BIIZ
            <ArrowRight size={16} />
          </Link>
          <Link to="/aujourdhui/demo" className="bz-btn bz-btn-ghost">
            Voir la démo
          </Link>
        </div>

        <div className="mt-20 grid gap-3 md:grid-cols-3">
          {SPACES.map((s) => (
            <div key={s.name} className="bz-panel p-5">
              <s.icon size={20} style={{ color: s.color }} />
              <p className="mt-4 font-semibold">{s.name}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--bz-mute)]">{s.line}</p>
            </div>
          ))}
        </div>

        <div className="bz-panel mt-3 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <MaximusMark size={34} />
          <div>
            <p className="font-semibold">Maximus</p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--bz-mute)]">
              Chaque matin, il lit ce que tu as le droit de voir et te dit où tu en es, ce qui
              bloque et tes trois priorités. Il propose, tu décides : il ne modifie rien.
            </p>
          </div>
        </div>
      </main>

      <footer className="mx-auto max-w-5xl px-6 pb-10 text-xs text-[var(--bz-faint)]">
        BIIZ par Axium Studios
      </footer>
    </div>
  );
}
