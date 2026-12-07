/** AXIUM SOP — diagnostic pré-lancement, sans GO automatique ni mutation métier. */
export type LaunchState = "documented" | "partial" | "unverified";

export type LaunchCampaign = {
  id: string;
  name: string;
  status: string;
  objective: string | null;
  offer: string | null;
  target: string | null;
  budget: string | number | null;
};

export type LaunchLink = {
  id: string;
  code: string;
  campaign_id: string | null;
  utm_source: string;
  utm_medium: string;
};
export type LaunchCreative = { id: string; campaign_id: string | null; status: string; title: string };
export type LaunchAdReport = { id: string; campaign_id: string | null; spend: number | string };
export type LaunchStage = { index: number; title: string; state: LaunchState; evidence: string; next: string };

export function assessLaunch(
  campaign: LaunchCampaign,
  allLinks: LaunchLink[],
  allCreatives: LaunchCreative[],
  allReports: LaunchAdReport[],
): { stages: LaunchStage[]; links: LaunchLink[]; creatives: LaunchCreative[]; spendReported: number } {
  const links = allLinks.filter((l) => l.campaign_id === campaign.id);
  const creatives = allCreatives.filter((c) => c.campaign_id === campaign.id);
  const reports = allReports.filter((a) => a.campaign_id === campaign.id);
  const validCreatives = creatives.filter((c) => ["valide", "programme", "publie"].includes(c.status));
  const channels = new Set(links.map((l) => `${l.utm_source}/${l.utm_medium}`));
  const budget = campaign.budget === null ? null : Number(campaign.budget);
  const spendReported = reports.reduce((s, a) => s + (Number(a.spend) || 0), 0);
  const stages: LaunchStage[] = [
    {
      index: 1, title: "Business, offre et capacité",
      state: campaign.offer && campaign.target ? "partial" : "unverified",
      evidence: campaign.offer && campaign.target ? "Offre et cible renseignées dans la campagne." : "Offre ou cible absente de la campagne.",
      next: "Confirmer la marge, les prix, le planning et la capacité terrain avec le client.",
    },
    {
      index: 2, title: "Objectif et seuil économique",
      state: campaign.objective && budget !== null && Number.isFinite(budget) && budget > 0 ? "partial" : "unverified",
      evidence: campaign.objective ? `Objectif décrit ; budget prévisionnel ${budget !== null && Number.isFinite(budget) ? budget + " €" : "non renseigné"}.` : "Objectif commercial non décrit.",
      next: "Valider le KPI principal et le CPA maximal à partir de la marge, puis approuver le budget.",
    },
    {
      index: 3, title: "Parcours d'acquisition",
      state: channels.size >= 2 ? "documented" : links.length ? "partial" : "unverified",
      evidence: links.length ? `${links.length} lien(s) BIIZ ; ${channels.size} canal(aux) source/média distinct(s).` : "Aucun lien de parcours rattaché.",
      next: "Brancher chaque source sur le bon parcours (publicité, organic, page ou conversation).",
    },
    {
      index: 4, title: "Budget, créatifs et stack",
      state: validCreatives.length >= 2 ? "partial" : "unverified",
      evidence: `${creatives.length} brief(s)/créa(s) ; ${validCreatives.length} création(s) validée(s).`,
      next: "Obtenir 2 médias réels, droits de diffusion, prix exacts, conformité et validation client.",
    },
    {
      index: 5, title: "Tracking et configuration",
      state: links.length ? "partial" : "unverified",
      evidence: links.length ? "Liens UTM créés ; événements métier non réconciliés ici." : "Liens UTM manquants.",
      next: "Prouver l'attribution conversation → RDV/devis/achat serveur sans double compte.",
    },
    {
      index: 6, title: "Recette de bout en bout",
      state: "unverified",
      evidence: "Aucune recette E2E certifiée n'est enregistrée par ce module.",
      next: "Tester sur mobile, vérifier la réservation/le devis réel et conserver les preuves.",
    },
    {
      index: 7, title: "Lancement média",
      state: campaign.status === "brouillon" ? "documented" : "partial",
      evidence: `Statut enregistré dans BIIZ : ${campaign.status}. Cela ne prouve pas l'état du compte Meta.`,
      next: "Activation payante seulement après GO commercial, technique et budgétaire explicite.",
    },
    {
      index: 8, title: "Pilotage, décisions et traçabilité",
      state: reports.length ? "partial" : "unverified",
      evidence: `${reports.length} enregistrement(s) Ads BIIZ ; ${spendReported.toFixed(2)} € de dépenses déclarées.`,
      next: "Comparer avec Meta et le système métier ; documenter STOP/MAINTENIR/OPTIMISER/SCALE.",
    },
  ];
  return { stages, links, creatives, spendReported };
}

export function launchIsApproved(_stages: LaunchStage[]): boolean {
  // La décision de lancement exige une preuve d'approbation humaine et une recette E2E.
  // Aucun calcul automatique sur des champs de brouillon ne peut se substituer à elles.
  return false;
}
