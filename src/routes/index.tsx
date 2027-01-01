import { useEffect } from "react";
import { ArrowRight, Megaphone, Radar, Briefcase, BookOpen } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { MaximusMark } from "@/components/biiz/maximus";
import { BiizMark } from "@/components/biiz/today-app";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AXIUM HQ — Agence logicielle" },
      {
        name: "description",
        content:
          "Direction générale, Studio, Growth et Core : l’agence logicielle interne AXIUM GROUP.",
      },
      { property: "og:title", content: "AXIUM HQ — Agence logicielle" },
      {
        property: "og:description",
        content:
          "Direction générale, Studio, Growth et Core : l’agence logicielle interne AXIUM GROUP.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const SPACES = [
  { icon: Radar, name: "AXIUM HQ", line: "Direction générale, portefeuille, missions, objectifs et décisions.", color: "var(--bz-signal)" },
  { icon: Briefcase, name: "AXIUM Studio", line: "Produit, design, développement, qualité, déploiement et maintenance.", color: "var(--bz-amber)" },
  { icon: Megaphone, name: "AXIUM Growth", line: "Stratégie, acquisition, contenus, conversion, attribution et fidélisation.", color: "var(--bz-sky)" },
  { icon: BookOpen, name: "AXIUM Core", line: "Référentiel, workflows, agents, données, intégrations et sécurité.", color: "var(--bz-mute)" },
];

function Index() {
  const navigate = useNavigate();
  // Signed in already: the product starts at "Aujourd'hui", not on a pitch.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/os", replace: true });
    });
  }, [navigate]);

  return (
    <div className="bz-scope bizos min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <BiizMark />
          AXIUM HQ
        </span>
        <Link to="/auth" className="bz-btn bz-btn-ghost text-sm">
          Se connecter
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-16 pt-14 md:pt-24">
        <p className="bz-eyebrow">AXIUM GROUP · 2027</p>
        <h1 className="mt-4 max-w-3xl text-[clamp(40px,7vw,76px)] font-semibold leading-[0.98] tracking-[-0.05em]">
          La direction.
          <br />
          <span className="text-[var(--bz-mute)]">L’agence. Les résultats.</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--bz-mute)]">
          Un espace de travail unique pour diriger AXIUM, produire les solutions clients et piloter leur croissance.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link to="/auth" className="bz-btn bz-btn-primary">
            Ouvrir AXIUM HQ
            <ArrowRight size={16} />
          </Link>
          <Link to="/os/demo" className="bz-btn bz-btn-ghost">
            Voir la démo
          </Link>
        </div>

        <div className="mt-20 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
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
        AXIUM GROUP · Système opérationnel interne
      </footer>
    </div>
  );
}
