import { useState,useRef } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import type { Backend,Contract,ContractInput,ContractState,FinanceKind } from "./backend";
import { Label, ErrorLine,errorText } from "./primitives";
import { localDate } from "@/lib/os";

const field="bz-field",btn="bz-btn",box="rounded-xl border border-white/10 p-3 space-y-3";
const val=(f:FormData,k:string)=>String(f.get(k)??"").trim();
const opt=(f:FormData,k:string)=>val(f,k)||null;
const money=(n:number|null)=>n===null?"Non renseigné":new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR"}).format(Number(n)/100);
const decimal=(n:number|null)=>n===null?"":(Number(n)/100).toFixed(2);
const states:Record<ContractState,string>={draft:"Brouillon",signed:"Signé",active:"Actif",ended:"Terminé",archived:"Archivé"};
const kinds:Record<FinanceKind,string>={receivable:"Créance",receipt:"Encaissement",expense:"Dépense",commission:"Calcul de commission"};
export function parseCents(raw:string):number|null{
 const s=raw.trim().replace(",",".");
 if(!s)return null;
 if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))throw Error("Montant invalide : deux décimales au maximum.");
 const [whole,fraction=""]=s.split(".");
 const n=Number(whole)*100+Number((fraction+"00").slice(0,2));
 if(!Number.isSafeInteger(n)||n>100000000000)throw Error("Montant hors limite.");
 return n;
}
export function ProjectFinance({orgId,projectId,backend}:{orgId:string;projectId:string;backend:Backend}){
 const qc=useQueryClient(),key=["axium-finance",backend.mode,backend.userId,orgId,projectId];
 const q=useQuery({queryKey:key,enabled:backend.mode==="live"&&!!backend.listProjectFinance,queryFn:()=>backend.listProjectFinance!(orgId,projectId)});
 const [contractForm,setContractForm]=useState(false),[editing,setEditing]=useState<Contract|null>(null);
 const [operation,setOperation]=useState<FinanceKind|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const request=useRef<{signature:string;id:string}|null>(null),contractRequest=useRef<string|null>(null);
 async function execute(fn:()=>Promise<void>){setBusy(true);setError("");setMessage("");try{await fn();await Promise.all([qc.invalidateQueries({queryKey:key}),qc.invalidateQueries({queryKey:["axium-overview",backend.mode,backend.userId,orgId]})]);}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 if(backend.mode!=="live"||!backend.listProjectFinance)return <p className="text-sm text-slate-400">Registre financier indisponible dans ce mode.</p>;
 if(q.isPending)return <p className="text-sm">Lecture des contrats et écritures…</p>;
 if(q.isError)return <div role="alert" className="space-y-2 text-sm text-red-300">Lecture impossible ; ne pas assimiler cette erreur à zéro.<button type="button" className={btn} onClick={()=>void q.refetch()}>Réessayer</button></div>;
 const data=q.data!;
 const declared=data.receivables.reduce((a,r)=>a+Number(r.amount_cents),0),received=data.receivables.reduce((a,r)=>a+Number(r.received_cents),0);
 const expenses=data.expenses.filter(e=>e.state==="verified").reduce((a,e)=>a+Number(e.amount_cents),0);
 const signed=data.contracts.filter(c=>["signed","active","ended"].includes(c.state));
 return <div className="space-y-4">
 <p className="text-sm text-slate-300">Registre déclaratif EUR relié aux créances et encaissements HQ existants. Aucun paiement, aucune signature ou facture légale n'est déclenché.</p>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Créances liées",declared],["Encaissements saisis",received],["Reste à encaisser",declared-received],["Coûts vérifiés saisis",expenses]].map(([label,n])=><div key={String(label)} className="rounded border border-white/10 p-2"><p className="text-xs text-slate-400">{label}</p><p className="font-semibold tabular-nums">{money(Number(n))}</p></div>)}</div>
 <p className="text-xs text-slate-400">Cumul des seules écritures rattachées. Ni le CA exhaustif ni la marge nette ne peuvent être déduits sans rapprochement complet.</p>
 <div className="flex flex-wrap gap-2">{backend.saveContract&&<button type="button" className={btn} onClick={()=>{setEditing(null);contractRequest.current=null;setContractForm(!contractForm);setOperation(null);}}>Contrat +</button>}{backend.recordProjectFinance&&Object.entries(kinds).map(([k,label])=><button type="button" key={k} className={btn} onClick={()=>{setContractForm(false);setOperation(operation===k?null:k as FinanceKind);request.current=null;}}>{label} +</button>)}</div>
 {contractForm&&<form key={editing?.id??"new"} className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
  const commission=parseCents(val(f,"commission"));
  if(commission!==null&&commission>10000)throw Error("Le taux doit être compris entre 0 et 100 %.");
  const input:ContractInput={company_id:val(f,"company"),reference:val(f,"reference"),title:val(f,"title"),state:val(f,"state") as ContractState,signed_on:opt(f,"signed_on"),starts_on:opt(f,"starts_on"),ends_on:opt(f,"ends_on"),currency:"EUR",fixed_fee_cents:parseCents(val(f,"fixed")),recurring_fee_cents:parseCents(val(f,"recurring")),recurrence_months:opt(f,"interval")?Number(val(f,"interval")):null,commission_bps:commission,commission_basis:val(f,"basis"),payment_terms:val(f,"terms"),commitments:val(f,"commitments"),evidence_ref:val(f,"evidence")};
  const id=editing?.id??(contractRequest.current??=crypto.randomUUID());
  await backend.saveContract!(orgId,projectId,id,editing?.revision??0,input,val(f,"reason"));
  setContractForm(false);setEditing(null);contractRequest.current=null;setMessage("Contrat enregistré.");
 });}}>
 <h4 className="font-medium">{editing?"Modifier le contrat":"Nouveau contrat"}</h4>
 <Label text="Entreprise cliente"><select name="company" required className={field} defaultValue={editing?.company_id??""}><option value="">Choisir l’entreprise existante</option>{data.companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>
 {!data.companies.length&&<p className="text-xs text-slate-400">Aucune entreprise détenue accessible. Créer le client dans le registre entreprises existant.</p>}
 <Label text="Référence"><input name="reference" className={field} defaultValue={editing?.reference??""} required maxLength={120}/></Label>
 <Label text="Intitulé"><input name="title" className={field} defaultValue={editing?.title??""} required maxLength={200}/></Label>
 <Label text="Statut"><select name="state" className={field} defaultValue={editing?.state??"draft"}>{Object.entries(states).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></Label>
 <div className="grid gap-2 sm:grid-cols-3"><Label text="Signature"><input name="signed_on" type="date" className={field} defaultValue={editing?.signed_on??""} max={localDate()}/></Label><Label text="Début"><input name="starts_on" type="date" className={field} defaultValue={editing?.starts_on??""}/></Label><Label text="Fin"><input name="ends_on" type="date" className={field} defaultValue={editing?.ends_on??""}/></Label></div>
 <div className="grid gap-2 sm:grid-cols-2"><Label text="Forfait EUR"><input name="fixed" inputMode="decimal" className={field} defaultValue={decimal(editing?.fixed_fee_cents??null)}/></Label><Label text="Récurrent EUR"><input name="recurring" inputMode="decimal" className={field} defaultValue={decimal(editing?.recurring_fee_cents??null)}/></Label><Label text="Intervalle récurrent (mois)"><input name="interval" type="number" min={1} max={120} className={field} defaultValue={editing?.recurrence_months??""}/></Label><Label text="Commission (%)"><input name="commission" inputMode="decimal" className={field} defaultValue={decimal(editing?.commission_bps??null)}/></Label></div>
 <Label text="Assiette contractuelle exacte de commission"><textarea name="basis" className={field} defaultValue={editing?.commission_basis??""} maxLength={2000}/></Label>
 <Label text="Modalités de règlement"><textarea name="terms" className={field} defaultValue={editing?.payment_terms??""} maxLength={4000}/></Label>
 <Label text="Engagements et livrables"><textarea name="commitments" className={field} defaultValue={editing?.commitments??""} required maxLength={10000}/></Label>
 <Label text="Référence de preuve de signature"><input name="evidence" className={field} defaultValue={editing?.evidence_ref??""} maxLength={2000}/></Label>
 <Label text="Motif de création ou modification"><input name="reason" className={field} required minLength={3} maxLength={2000}/></Label>
 <p className="text-xs text-slate-400">Un contrat signé/actif exige une date de signature et sa preuve. Une valeur vide reste inconnue.</p>
 <button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer</button>
 </form>}
 {operation&&<form key={operation} className={box} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void execute(async()=>{
  const amount=parseCents(val(f,"amount"));if(amount===null)throw Error("Montant requis.");
  const input:Record<string,string|number|null>={amount_cents:amount,evidence_ref:val(f,"evidence")};
  if(operation==="receivable"){input.contract_id=val(f,"contract");input.label=val(f,"label");input.due_on=opt(f,"due");}
  if(operation==="receipt"){input.receivable_id=val(f,"receivable");input.received_on=val(f,"date");}
  if(operation==="expense"){input.label=val(f,"label");input.category=val(f,"category");input.incurred_on=val(f,"date");input.state=val(f,"state");}
  if(operation==="commission"){input.contract_id=val(f,"contract");input.period_start=val(f,"start");input.period_end=val(f,"end");}
  const sig=JSON.stringify({operation,input});if(request.current?.signature!==sig)request.current={signature:sig,id:crypto.randomUUID()};
  await backend.recordProjectFinance!(orgId,projectId,request.current.id,operation,input);request.current=null;setOperation(null);setMessage("Écriture déclarative enregistrée.");
 });}}>
 <h4 className="font-medium">{kinds[operation]}</h4>
 {(operation==="receivable"||operation==="commission")&&<Label text="Contrat signé"><select name="contract" className={field} required><option value="">Choisir</option>{signed.filter(c=>operation!=="commission"||c.commission_bps!==null).map(c=><option key={c.id} value={c.id}>{c.reference} · {c.title}{operation==="commission"?" · "+decimal(c.commission_bps)+" %":""}</option>)}</select></Label>}
 {operation==="receipt"&&<Label text="Créance liée"><select name="receivable" className={field} required><option value="">Choisir</option>{data.receivables.filter(r=>Number(r.received_cents)<Number(r.amount_cents)).map(r=><option key={r.id} value={r.id}>{r.label} · reste {money(Number(r.amount_cents)-Number(r.received_cents))}</option>)}</select></Label>}
 {(operation==="receivable"||operation==="expense")&&<Label text="Libellé"><input name="label" required className={field} maxLength={200}/></Label>}
 <Label text={operation==="commission"?"Assiette constatée EUR":"Montant EUR"}><input name="amount" required inputMode="decimal" className={field}/></Label>
 {operation==="receivable"&&<Label text="Échéance"><input name="due" type="date" className={field}/></Label>}
 {(operation==="receipt"||operation==="expense")&&<Label text="Date constatée"><input name="date" type="date" className={field} required max={localDate()}/></Label>}
 {operation==="expense"&&<><Label text="Catégorie"><input name="category" required className={field} maxLength={120}/></Label><Label text="État de preuve"><select name="state" className={field}><option value="declared">Déclarée</option><option value="verified">Vérifiée par la direction</option></select></Label></>}
 {operation==="commission"&&<div className="grid grid-cols-2 gap-2"><Label text="Début période"><input name="start" type="date" required className={field}/></Label><Label text="Fin période"><input name="end" type="date" required max={localDate()} className={field}/></Label></div>}
 <Label text="Référence de preuve"><input name="evidence" required className={field} maxLength={operation==="receipt"?500:2000}/></Label>
 <p className="text-xs text-slate-400">{operation==="commission"?"Calcul sur l'assiette saisie et le taux contractuel. Aucune créance ni facture n'est émise automatiquement.":"Saisie de gestion uniquement, aucun mouvement bancaire."}</p>
 <button type="submit" className="bz-btn bz-btn-primary" disabled={busy}>Enregistrer</button>
 </form>}
 <h4 className="text-sm font-semibold">Contrats</h4>
 {!data.contracts.length&&<p className="text-xs text-slate-400">Aucun contrat structuré enregistré.</p>}
 {data.contracts.map(c=><div key={c.id} className={box}><p className="font-medium">{c.reference} · {c.title}</p><p className="text-xs text-slate-400">{states[c.state]} · {data.companies.find(x=>x.id===c.company_id)?.name??"Entreprise liée"} · Révision {c.revision}</p><p className="text-sm">Forfait {money(c.fixed_fee_cents)} · Récurrent {money(c.recurring_fee_cents)}{c.recurrence_months?" / "+c.recurrence_months+" mois":""} · Commission {c.commission_bps===null?"Non renseignée":decimal(c.commission_bps)+" %"}</p>
 <details className="text-xs space-y-2"><summary className="cursor-pointer">Engagements et preuve</summary><p className="whitespace-pre-wrap">{c.commitments}</p><p className="whitespace-pre-wrap">{c.commission_basis}</p><p className="whitespace-pre-wrap">{c.payment_terms}</p><p>Signature : {c.signed_on??"Non renseignée"} · {c.evidence_ref||"Preuve absente"}</p></details>
 {backend.saveContract&&<button type="button" className={btn} onClick={()=>{setEditing(c);setOperation(null);setContractForm(true);}}>Modifier</button>}</div>)}
 <h4 className="text-sm font-semibold">Créances et encaissements</h4>
 {!data.receivables.length&&<p className="text-xs text-slate-400">Aucune créance liée.</p>}
 {data.receivables.map(r=><div key={r.id} className={box}><p className="font-medium">{r.label} · {money(r.amount_cents)}</p><p className="text-xs">Reçu {money(r.received_cents)} · Reste {money(Number(r.amount_cents)-Number(r.received_cents))} · Échéance {r.due_on??"Non renseignée"}</p><p className="text-xs break-words text-slate-400">Preuve : {r.evidence_ref}</p>{r.receipts.map(x=><p key={x.id} className="text-xs break-words">{x.received_on} · {money(x.amount_cents)} · {x.reference}</p>)}</div>)}
 <h4 className="text-sm font-semibold">Dépenses enregistrées</h4>{!data.expenses.length&&<p className="text-xs text-slate-400">Aucune dépense enregistrée.</p>}{data.expenses.map(x=><div key={x.id} className={box}><p className="text-sm">{x.label} · {money(x.amount_cents)}</p><p className="text-xs break-words text-slate-400">{x.incurred_on} · {x.category} · {x.state==="verified"?"Vérifiée par la direction":"Déclarée"} · {x.evidence_ref}</p></div>)}
 <h4 className="text-sm font-semibold">Commissions calculées</h4>{!data.commissions.length&&<p className="text-xs text-slate-400">Aucun calcul enregistré.</p>}{data.commissions.map(x=><div key={x.id} className={box}><p className="text-sm">{money(x.base_amount_cents)} × {decimal(x.rate_bps)} % = {money(x.amount_cents)}</p><p className="text-xs break-words text-slate-400">{x.period_start} – {x.period_end} · {x.basis} · {x.evidence_ref} · calcul, pas un encaissement</p></div>)}
 <p className="text-xs text-slate-400">Lecture du registre : {new Date(data.read_at).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p>
 <button type="button" className={btn} onClick={()=>void q.refetch()} disabled={q.isFetching}>Actualiser</button>
 <ErrorLine error={error}/>{message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}
 </div>;
}
