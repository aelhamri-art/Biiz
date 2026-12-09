// Fictional Loukas build for the public BizOS demo. Never sent to the database.
import type { Build, Spec } from "@/lib/loukas";

export const DEMO_SPEC: Spec = {
  title: "Réserv'Atelier",
  client: "Atelier Nova",
  kind: "webapp",
  pitch: "Les clients de l'atelier réservent un créneau et paient l'acompte en moins d'une minute.",
  users: [
    "Clients particuliers qui réservent un atelier",
    "L'équipe de l'atelier qui gère le planning",
  ],
  features: [
    {
      name: "Calendrier des créneaux en temps réel",
      why: "Fin des allers-retours par message",
      priority: "must",
    },
    { name: "Paiement de l'acompte en ligne", why: "Réduit les absences", priority: "must" },
    { name: "Rappel SMS la veille", why: "Moins de rendez-vous manqués", priority: "must" },
    {
      name: "Back-office planning de l'équipe",
      why: "Une seule source de vérité",
      priority: "must",
    },
    { name: "Liste d'attente automatique", why: "Remplit les annulations", priority: "should" },
    { name: "Bons cadeaux", why: "Nouveau revenu", priority: "could" },
  ],
  stack: [
    { layer: "Interface", choice: "React + Tailwind", why: "Rapide à livrer, responsive natif" },
    {
      layer: "Données et comptes",
      choice: "Postgres managé avec règles d'accès",
      why: "Chaque client ne voit que ses réservations",
    },
    {
      layer: "Paiement",
      choice: "Stripe Checkout",
      why: "Conforme, aucun numéro de carte chez nous",
    },
    { layer: "SMS", choice: "Fournisseur SMS européen", why: "Délivrabilité et RGPD" },
  ],
  milestones: [
    {
      title: "Socle et maquette validée",
      deliverable: "Préproduction en ligne avec le parcours de réservation cliquable",
      days: 3,
    },
    {
      title: "Réservation et paiement",
      deliverable: "Réservation réelle avec acompte encaissé en mode test",
      days: 5,
    },
    {
      title: "Back-office et rappels",
      deliverable: "Planning équipe + SMS la veille envoyés sur un cas réel",
      days: 4,
    },
  ],
  acceptance: [
    "Un client réserve et paie l'acompte depuis son téléphone en moins d'une minute",
    "Un créneau réservé disparaît instantanément pour les autres clients",
    "Le rappel SMS part la veille à 18 h",
    "L'équipe déplace un rendez-vous depuis le back-office et le client est prévenu",
  ],
  risks: [
    "Double réservation au même instant : verrou côté base sur le créneau",
    "Coût SMS : plafond mensuel et bascule e-mail au-delà",
  ],
};

const DEMO_PROTOTYPE = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Réserv'Atelier</title><style>
*{box-sizing:border-box;margin:0}body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#07080b;color:#eef0f4;min-height:100vh;padding:28px;background-image:radial-gradient(60% 50% at 80% 0%,rgba(124,92,255,.25),transparent),radial-gradient(40% 40% at 0% 100%,rgba(61,220,151,.14),transparent)}
.top{display:flex;justify-content:space-between;align-items:center;max-width:980px;margin:0 auto 28px}.logo{font-weight:700;letter-spacing:-.02em}.logo b{color:#3ddc97}.pill{border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:8px 14px;font-size:13px;color:#a8adb8}
.wrap{max-width:980px;margin:0 auto;display:grid;grid-template-columns:1.3fr 1fr;gap:20px}@media(max-width:760px){.wrap{grid-template-columns:1fr}}
.card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);border-radius:22px;padding:22px;backdrop-filter:blur(10px)}h1{font-size:34px;letter-spacing:-.03em;line-height:1.05}h1 span{color:#8b93a3}.sub{color:#8b93a3;margin-top:10px;font-size:14px}
.days{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;margin-top:22px}.d{border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:10px 0;text-align:center;font-size:12px;color:#8b93a3;cursor:pointer;transition:.2s}.d b{display:block;font-size:18px;color:#eef0f4;margin-top:2px}.d:hover,.d.on{border-color:#7c5cff;background:rgba(124,92,255,.15)}
.slots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:16px}.s{border-radius:12px;padding:12px;text-align:center;font-variant-numeric:tabular-nums;background:rgba(255,255,255,.05);cursor:pointer;transition:.2s}.s:hover{background:rgba(61,220,151,.18)}.s.on{background:#3ddc97;color:#04120b;font-weight:700}.s.off{opacity:.3;text-decoration:line-through;pointer-events:none}
.sum p{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.07);font-size:14px;color:#a8adb8}.sum p b{color:#eef0f4}
.pay{width:100%;margin-top:18px;border:0;border-radius:14px;padding:15px;font-size:15px;font-weight:700;background:linear-gradient(90deg,#7c5cff,#3ddc97);color:#fff;cursor:pointer;box-shadow:0 10px 40px rgba(124,92,255,.35);transition:transform .15s}.pay:active{transform:scale(.98)}
.ok{display:none;text-align:center;padding:30px 0}.ok.show{display:block;animation:pop .5s}.ring{width:64px;height:64px;border-radius:50%;margin:0 auto 14px;display:grid;place-items:center;background:rgba(61,220,151,.15);border:1px solid #3ddc97;font-size:28px}@keyframes pop{from{opacity:0;transform:scale(.9)}}
</style></head><body><div class="top"><div class="logo">Réserv'<b>Atelier</b></div><div class="pill">Atelier Nova · Lyon</div></div>
<div class="wrap"><div class="card"><h1>Choisis ton atelier.<br><span>Paie l'acompte. C'est réservé.</span></h1><p class="sub">Céramique · 2 h · 6 places</p>
<div class="days" id="days"></div><div class="slots" id="slots"></div></div>
<div class="card"><div id="form" class="sum"><p>Atelier <b>Céramique</b></p><p>Date <b id="dt">—</b></p><p>Créneau <b id="sl">—</b></p><p>Acompte <b>15,00 €</b></p><button class="pay" id="pay">Réserver et payer l'acompte</button></div>
<div class="ok" id="ok"><div class="ring">✓</div><h2>C'est réservé</h2><p class="sub">Rappel SMS la veille à 18 h.</p></div></div></div>
<script>
var J=["lun","mar","mer","jeu","ven","sam","dim"],d=document.getElementById("days"),s=document.getElementById("slots"),pick={d:null,s:null};
for(var i=0;i<7;i++){var e=document.createElement("div");e.className="d"+(i===2?" on":"");e.innerHTML=J[i]+"<b>"+(10+i)+"</b>";(function(k,el){el.onclick=function(){[].forEach.call(d.children,function(c){c.classList.remove("on")});el.classList.add("on");pick.d=J[k]+" "+(10+k);document.getElementById("dt").textContent=pick.d;draw(k)}})(i,e);d.appendChild(e)}
function draw(k){s.innerHTML="";["10:00","11:30","14:00","15:30","17:00","18:30"].forEach(function(h,j){var b=document.createElement("div");b.className="s"+((j+k)%4===1?" off":"");b.textContent=h;b.onclick=function(){[].forEach.call(s.children,function(c){c.classList.remove("on")});b.classList.add("on");document.getElementById("sl").textContent=h};s.appendChild(b)})}
draw(2);pick.d="mer 12";document.getElementById("dt").textContent=pick.d;
document.getElementById("pay").onclick=function(){document.getElementById("form").style.display="none";document.getElementById("ok").classList.add("show")};
</script></body></html>`;

export function demoBuilds(orgId: string, at: (days: number) => string): Build[] {
  return [
    {
      id: "b-demo-1",
      org_id: orgId,
      title: DEMO_SPEC.title,
      client: DEMO_SPEC.client,
      kind: "webapp",
      brief:
        "L'atelier veut que ses clients réservent un atelier céramique en ligne, paient un acompte et reçoivent un rappel. L'équipe doit voir le planning et déplacer des rendez-vous.",
      spec: DEMO_SPEC,
      prototype_html: DEMO_PROTOTYPE,
      stage: "prototype",
      checks: [],
      live_url: null,
      project_id: null,
      sop_id: null,
      created_at: at(-1),
      updated_at: at(-1),
    },
  ];
}
