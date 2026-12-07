import { describe, expect, it } from "vitest";
import { assessLaunch, launchIsApproved } from "./launch-readiness";

const campaign = {
  id: "c1", name: "Test", status: "brouillon",
  objective: "Réservations réelles", offer: "Lavage dès 29 €",
  target: "Zone locale", budget: 70,
};
const links = [
  { id: "p", code: "paid", campaign_id: "c1", utm_source: "instagram", utm_medium: "paid_social" },
  { id: "o", code: "organic", campaign_id: "c1", utm_source: "instagram", utm_medium: "organic_social" },
];

describe("SOP AXIUM pré-lancement", () => {
  it("sépare payant et organic et détecte les liens rattachés", () => {
    const x = assessLaunch(campaign, links, [], []);
    expect(x.stages[2].state).toBe("documented");
    expect(x.links).toHaveLength(2);
  });
  it("ne classe pas deux briefs comme des créations validées", () => {
    const x = assessLaunch(campaign, links,
      [{ id: "a", campaign_id: "c1", status: "brief", title: "Avant-après" },
       { id: "b", campaign_id: "c1", status: "brief", title: "Démonstration" }], []);
    expect(x.stages[3].state).toBe("unverified");
  });
  it("ne transforme pas un budget saisi en approbation", () => {
    const x = assessLaunch(campaign, links, [], []);
    expect(x.stages[1].state).toBe("partial");
    expect(launchIsApproved(x.stages)).toBe(false);
  });
  it("ne considère jamais des UTM comme une recette de vente", () => {
    const x = assessLaunch(campaign, links, [], []);
    expect(x.stages[4].state).toBe("partial");
    expect(x.stages[5].state).toBe("unverified");
  });
  it("ne confond pas le statut BIIZ avec une campagne Meta lancée", () => {
    const x = assessLaunch({ ...campaign, status: "active" }, links, [], []);
    expect(x.stages[6].evidence).toContain("ne prouve pas");
    expect(launchIsApproved(x.stages)).toBe(false);
  });
  it("ne mélange pas des campagnes appartenant au même espace", () => {
    const x = assessLaunch(campaign, [...links, { id: "other", code: "other", campaign_id: "c2", utm_source: "google", utm_medium: "cpc" }], [], []);
    expect(x.links).toHaveLength(2);
  });
  it("déclare la dépense réellement saisie, pas un budget supposé", () => {
    const x = assessLaunch(campaign, links, [], [{ id: "ad1", campaign_id: "c1", spend: "12.5" }, { id: "ad2", campaign_id: "c2", spend: 500 }]);
    expect(x.spendReported).toBe(12.5);
  });
});
