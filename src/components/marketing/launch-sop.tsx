import { useMemo, useState } from "react";
import { ClipboardCopy, ShieldCheck, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { assessLaunch, launchIsApproved, type LaunchState } from "@/lib/launch-readiness";
import type { MarketingData } from "./use-marketing";

const styles: Record<LaunchState, string> = {
  documented: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/30 dark:text-sky-200 dark:border-sky-800",
  partial: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:border-amber-800",
  unverified: "bg-muted text-muted-foreground border-border",
};
const names: Record<LaunchState, string> = {
  documented: "Préparé / documenté",
  partial: "Partiel / à confirmer",
  unverified: "Non vérifié",
};

export function LaunchSopPanel({ m }: { m: MarketingData }) {
  const [selectedId, setSelectedId] = useState("");
  const campaigns = m.campaigns.data ?? [];
  const selected = campaigns.find((c) => c.id === selectedId) ?? campaigns[0];
  const assessment = useMemo(() => selected ? assessLaunch(
    selected,
    m.links.data ?? [],
    m.contents.data ?? [],
    m.ads.data ?? [],
  ) : null, [selected, m.links.data, m.contents.data, m.ads.data]);

  if (!selected || !assessment) return (
    <section className="rounded-xl border bg-card p-5">
      <h3 className="text-sm font-semibold">SOP AXIUM · Dossier de lancement</h3>
      <p className="mt-2 text-sm text-muted-foreground">Créez une campagne dans Marketing pour afficher les huit étapes de contrôle.</p>
    </section>
  );

  const tracked = new Set(assessment.links.map((l) => l.id));
  const clickCount = (m.clicks.data ?? []).filter((c) => tracked.has(c.link_id)).length;
  const legacyConversions = (m.conversions.data ?? []).filter((e) => e.link_id && tracked.has(e.link_id)).length;
  const ready = launchIsApproved(assessment.stages);
  const linksToCopy = assessment.links.map((l) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${l.utm_source}/${l.utm_medium}: ${origin}/r/${l.code}`;
  }).join("\n");

  async function copyLinks() {
    try {
      await navigator.clipboard.writeText(linksToCopy);
      toast.success("Liens de suivi copiés");
    } catch { toast.error("Copie indisponible sur ce navigateur"); }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="SOP AXIUM dossier de lancement">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">AXIUM LABS / SOP 01-08</p>
          <h3 className="mt-1 text-lg font-semibold">Tour de contrôle · Pré-lancement</h3>
          <p className="mt-1 text-sm text-muted-foreground">Méthode réutilisable pour rendez-vous, devis, commandes et ventes.</p>
        </div>
        <span className={`w-fit rounded-full border px-3 py-1 text-xs font-semibold ${ready ? styles.documented : styles.partial}`}>
          {ready ? "GO validé" : "NO-GO automatique · preuve humaine requise"}
        </span>
      </div>
      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="launch-sop-campaign">Campagne à auditer</label>
        <select id="launch-sop-campaign" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={selected.id} onChange={(e) => setSelectedId(e.target.value)}>
          {campaigns.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Clics de liens BIIZ</p><p className="mt-1 text-2xl font-semibold tabular-nums">{clickCount}</p><p className="text-[11px] text-muted-foreground">Non uniques, non équivalents à des prospects</p></div>
        <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Conversions du tracker public</p><p className="mt-1 text-2xl font-semibold tabular-nums">{legacyConversions}</p><p className="text-[11px] text-muted-foreground">N'inclut pas les événements métier BIIZ Data</p></div>
        <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Dépenses Ads saisies dans BIIZ</p><p className="mt-1 text-2xl font-semibold tabular-nums">{assessment.spendReported.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</p><p className="text-[11px] text-muted-foreground">Pas de synchronisation Meta garantie</p></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {assessment.stages.map((s) => <article key={s.index} className="rounded-lg border bg-background p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h4 className="text-sm font-semibold"><span className="mr-2 text-primary">{String(s.index).padStart(2, "0")}</span>{s.title}</h4>
            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${styles[s.state]}`}>{names[s.state]}</span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{s.evidence}</p>
          <p className="mt-2 text-xs"><span className="font-semibold">Prochaine preuve :</span> {s.next}</p>
        </article>)}
      </div>
      {assessment.links.length > 0 && <div className="rounded-lg border bg-background p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Liens d'acquisition par source</p>
          <Button size="sm" variant="outline" type="button" onClick={()=>void copyLinks()}><ClipboardCopy className="size-4" />Copier</Button>
        </div>
        <ul className="mt-2 space-y-1 text-xs">
          {assessment.links.map((l) => <li key={l.id} className="flex flex-wrap justify-between gap-2 border-t pt-2">
            <span className="font-mono">{l.utm_source} / {l.utm_medium}</span>
            <span className="font-mono text-muted-foreground">/r/{l.code}</span>
          </li>)}
        </ul>
      </div>}
      <div className="flex items-start gap-2 rounded-lg border border-amber-300/50 bg-amber-50/60 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p><strong>Aucune autorisation de dépense ici.</strong> Une campagne en statut BIIZ « active », des liens UTM ou deux créatifs validés ne prouvent ni le lancement Meta ni l'attribution d'une vente. Les étapes 5-6 nécessitent des tests réels et une validation humaine externe.</p>
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4" />Lecture seule · aucune modification Sales/OS · aucune activation publicitaire depuis ce module.</p>
    </section>
  );
}
