import { describe, expect, it } from "vitest";
import {
  PREVIEW_CSP,
  checklist,
  gate,
  launchGate,
  missionsFromSpec,
  parsePrototype,
  parseSpec,
  previewDocument,
  sopFromSpec,
} from "@/lib/loukas";
import { DEMO_SPEC } from "@/components/bizos/loukas-demo";

const spec = DEMO_SPEC;

describe("Loukas", () => {
  it("reads a spec wrapped in prose and refuses an incomplete one", () => {
    expect(parseSpec("Voici :\n" + JSON.stringify(spec) + "\nBonne journée").title).toBe(spec.title);
    expect(() => parseSpec('{"title":"x"}')).toThrow(/incomplet/);
    expect(() => parseSpec("pas de json")).toThrow(/lisible/);
  });

  it("extracts a whole HTML document and refuses fragments", () => {
    const html = "<!DOCTYPE html><html><head></head><body>ok</body></html>";
    expect(parsePrototype("```html\n" + html + "\n```")).toBe(html);
    expect(() => parsePrototype("<div>hello</div>")).toThrow();
    expect(() => parsePrototype("<!DOCTYPE html><html><body>")).toThrow(/incomplète/);
  });

  it("pins a no-network CSP and strips refresh, base and competing CSP tags", () => {
    const out = previewDocument(
      '<!DOCTYPE html><html><head><base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><meta http-equiv="Content-Security-Policy" content="default-src *"></head><body></body></html>',
    );
    expect(out).toContain(PREVIEW_CSP);
    expect(out).not.toMatch(/<base|refresh|default-src \*/i);
    expect(PREVIEW_CSP).toContain("default-src 'none'");
    expect(PREVIEW_CSP).not.toMatch(/connect-src|https?:/);
  });

  it("plans one mission per milestone plus recette and launch, with cumulative dates", () => {
    const ms = missionsFromSpec(spec, "2026-12-01");
    expect(ms).toHaveLength(spec.milestones.length + 2);
    expect(ms[0]!.due_on).toBe("2026-12-04");
    expect(ms.at(-1)!.title).toMatch(/Mise en ligne$/);
    expect(ms.at(-1)!.priority).toBe("P0");
  });

  it("writes an SOP with acceptance and launch steps, one per line", () => {
    const sop = sopFromSpec(spec);
    const lines = sop.steps.split("\n");
    expect(lines.filter((l) => l.startsWith("Recette :"))).toHaveLength(spec.acceptance.length);
    expect(lines.some((l) => l.startsWith("Mise en ligne :"))).toBe(true);
  });

  it("never advances without proof", () => {
    const base = { spec, prototype_html: null, project_id: null, checks: [] as number[], live_url: null };
    expect(gate({ ...base, stage: "prototype" }, []).ok).toBe(false);
    expect(gate({ ...base, stage: "prototype", prototype_html: "<html></html>" }, []).ok).toBe(true);
    const missions = [
      { title: `${spec.title} · Socle`, status: "done" },
      { title: `${spec.title} · Recette client`, status: "todo" },
      { title: `${spec.title} · Mise en ligne`, status: "todo" },
    ];
    expect(gate({ ...base, stage: "construction", project_id: "p" }, missions).ok).toBe(true);
    expect(gate({ ...base, stage: "construction", project_id: "p" }, [{ title: "x · Socle", status: "doing" }]).ok).toBe(false);
    const { recette, launch } = checklist(spec);
    const all = [...recette, ...launch].map((_, i) => i);
    expect(launchGate({ spec, checks: all, live_url: "http://site.fr" }).ok).toBe(false);
    expect(launchGate({ spec, checks: all.slice(recette.length), live_url: "https://site.fr" }).ok).toBe(false);
    expect(launchGate({ spec, checks: all, live_url: "https://site.fr" }).ok).toBe(true);
  });
});
