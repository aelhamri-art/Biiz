// Blank, reusable SOP templates generated from the stored steps of any procedure.
// Output is a standalone HTML document: it opens offline, prints on A4 and
// "Save as PDF" from the print dialog gives the PDF. Nothing is uploaded.
import { sopSteps } from "@/lib/os";
import type { Sop } from "@/lib/bizos";

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export function sopFileName(sop: Pick<Sop, "title" | "version">): string {
  const slug =
    sop.title
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "procedure";
  return `SOP_${slug}_v${sop.version}.html`;
}

export function sopTemplateHtml(
  sop: Pick<Sop, "title" | "pole" | "version" | "steps">,
  organisation: string,
): string {
  const steps = sopSteps(sop.steps);
  const rows = steps
    .map(
      (s, i) =>
        `<tr><td class="n">${String(i + 1).padStart(2, "0")}</td><td class="box"><span></span></td><td class="step">${esc(s)}</td><td class="w"></td><td class="w"></td><td class="w wide"></td></tr>`,
    )
    .join("");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(sop.title)} — modèle vierge v${sop.version}</title>
<style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}body{font:11pt/1.45 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#111;margin:0;padding:24px}
@media print{body{padding:0}.noprint{display:none}}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:16px}
h1{font-size:20pt;margin:4px 0 0;letter-spacing:-.02em}.eyebrow{font:600 8pt/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#555}
.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 18px;margin:0 0 18px}.meta div{border-bottom:1px solid #999;padding:14px 0 3px;font-size:8.5pt;color:#555}
table{width:100%;border-collapse:collapse}th{font:600 7.5pt/1 ui-monospace,Menlo,monospace;letter-spacing:.1em;text-transform:uppercase;color:#555;text-align:left;padding:6px 6px;border-bottom:1px solid #111}
td{border-bottom:1px solid #ccc;padding:9px 6px;vertical-align:top}td.n{font:600 9pt ui-monospace,Menlo,monospace;width:26px;color:#555}td.box{width:24px}td.box span{display:block;width:13px;height:13px;border:1.5px solid #111;border-radius:3px;margin-top:2px}
td.w{width:70px}td.wide{width:150px}tr{break-inside:avoid}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:26px}.sign div{border-top:1px solid #111;padding-top:6px;font-size:8.5pt;color:#555;height:56px}
.result{margin-top:20px;border:1px solid #111;border-radius:6px;padding:10px 12px;min-height:80px;font-size:8.5pt;color:#555}
footer{margin-top:18px;font-size:7.5pt;color:#777;display:flex;justify-content:space-between}
.noprint{margin-bottom:18px;padding:10px 12px;border-radius:8px;background:#f2f2f2;font-size:9.5pt}.noprint button{font:inherit;margin-left:8px;padding:4px 10px}
</style></head><body>
<p class="noprint">Modèle vierge réutilisable. <button onclick="print()">Imprimer / Enregistrer en PDF</button></p>
<header><div><div class="eyebrow">${esc(organisation)} · Procédure · ${esc(sop.pole)}</div><h1>${esc(sop.title)}</h1></div><div class="eyebrow">Version ${sop.version} · ${steps.length} étapes</div></header>
<section class="meta"><div>Projet / client</div><div>Responsable</div><div>Date de début</div><div>Mission BizOS (réf.)</div><div>Validé par</div><div>Date de clôture</div></section>
<table><thead><tr><th>#</th><th>✓</th><th>Étape</th><th>Fait le</th><th>Par</th><th>Preuve / lien</th></tr></thead><tbody>${rows}</tbody></table>
<div class="result">Résultat obtenu et preuve de réalisation :</div>
<section class="sign"><div>Exécutant — nom et signature</div><div>Validation — nom et signature</div></section>
<footer><span>BizOS · modèle généré depuis la procédure publiée v${sop.version}</span><span>Toute modification de méthode = nouvelle version.</span></footer>
</body></html>`;
}

export function downloadSop(sop: Sop, organisation: string) {
  const url = URL.createObjectURL(
    new Blob([sopTemplateHtml(sop, organisation)], { type: "text/html;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = sopFileName(sop);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Prints through a detached iframe: works inside embedded previews where pop-ups are blocked. */
export function printSop(sop: Sop, organisation: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  frame.srcdoc = sopTemplateHtml(sop, organisation);
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}

export function openSop(sop: Sop, organisation: string) {
  const url = URL.createObjectURL(
    new Blob([sopTemplateHtml(sop, organisation)], { type: "text/html;charset=utf-8" }),
  );
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
