import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Download, Printer, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const displayName = "AXIUM_SOP-TECH-001_Initialisation_projet.pdf";
// Temporary private fallback while the dedicated bucket migration is unavailable.
// Keep the payload under the existing organization / pole RLS. No public asset.
export const PDF_RECORD_PREFIX = "AXIUM-PDF-TECH001-V1:";
const pdfPole = "Product & Innovation";
const chunkSize = 16000;
const maxBytes = 256 * 1024;
type PdfChunk = { title:string; steps:string };
async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
}
async function loadPdf(orgId:string):Promise<Uint8Array<ArrayBuffer>|null> {
  const {data,error}=await supabase.from("os_sops").select("title,steps").eq("org_id",orgId).eq("version",1).eq("pole",pdfPole).like("title",PDF_RECORD_PREFIX+"%").order("title");
  if(error)throw error;
  const rows=(data??[]) as PdfChunk[];
  if(!rows.length)return null;
  const chunks=rows.map(row=>JSON.parse(row.steps) as {index:number;total:number;sha256:string;data:string});
  const first=chunks[0];
  if(!first)return null;
  if(first.total!==chunks.length||chunks.some((x,i)=>x.index!==i||x.total!==first.total||x.sha256!==first.sha256||typeof x.data!=="string"))throw new Error("Document incomplet ou corrompu.");
  const binary=atob(chunks.map(x=>x.data).join(""));
  if(binary.length>maxBytes||!binary.startsWith("%PDF-"))throw new Error("Document PDF invalide.");
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(await digest(bytes)!==first.sha256)throw new Error("Contrôle d’intégrité du PDF échoué.");
  return bytes;
}
const action = "inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2.5 text-sm disabled:opacity-50";

export function ProcedurePdf({ orgId, owner }: {orgId:string; owner:boolean}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const availability = useQuery({queryKey:["os-procedure-pdf",orgId],queryFn:async()=>Boolean(await loadPdf(orgId))});
  async function upload(file: File) {
    setBusy(true);setError("");
    try {
      if(!owner)throw new Error("Seul le propriétaire peut publier ce modèle.");
      if(file.size>maxBytes || await file.slice(0,5).text()!=="%PDF-") throw new Error("Sélectionnez le PDF original, 256 Ko maximum.");
      const bytes=new Uint8Array(await file.arrayBuffer());
      const sha256=await digest(bytes);
      let binary="";
      for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]!);
      const encoded=btoa(binary);
      const total=Math.ceil(encoded.length/chunkSize);
      const records=Array.from({length:total},(_,index)=>({org_id:orgId,pole:pdfPole,version:1,title:PDF_RECORD_PREFIX+String(index).padStart(4,"0"),steps:JSON.stringify({index,total,sha256,data:encoded.slice(index*chunkSize,(index+1)*chunkSize)})}));
      // One atomic request; existing unique key prevents overwriting v1.
      const {error}=await supabase.from("os_sops").insert(records);
      if(error)throw error;
      if(!await loadPdf(orgId))throw new Error("Le PDF n’a pas pu être vérifié après import.");
      await availability.refetch();
    } catch(e) {setError(String((e as {message?:string})?.message ?? "Import impossible."));}
    finally {setBusy(false);}
  }
  async function access(mode:"open"|"download"|"print"){
    const tab=mode!=="download"?window.open("about:blank","_blank"):null;
    if(mode!=="download"&&!tab){setError("Autorisez les nouvelles fenêtres ou téléchargez le PDF.");return;}
    if(tab)tab.opener=null;
    setBusy(true);setError("");
    try{
      const data=await loadPdf(orgId);
      if(!data)throw new Error("PDF indisponible.");
      const url=URL.createObjectURL(new Blob([data],{type:"application/pdf"}));
      if(mode==="download"){
        const a=document.createElement("a");a.href=url;a.download=displayName;document.body.appendChild(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
      }else if(tab){
        // Native PDF viewer provides the print command even on browsers that
        // disallow scripting PDF plugin windows (notably mobile browsers).
        tab.location.replace(url);
        if(mode==="print"){
          tab.addEventListener("load",()=>{try{tab.focus();tab.print();}catch{/* native viewer print fallback */}},{once:true});
        }
        // Keep the PDF available in the opened viewer while it is being used.
        const monitor=setInterval(()=>{if(tab.closed){clearInterval(monitor);URL.revokeObjectURL(url);}},2000);
      }
    }catch(e){tab?.close();setError(String((e as {message?:string})?.message??"PDF inaccessible."));}
    finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-white/10 bg-[#151d2b] p-4 space-y-3">
    <div className="flex items-start gap-3"><FileText className="text-[#c4f45b] shrink-0" size={26}/><div>
      <p className="text-xs uppercase tracking-wide text-slate-400">Technology · SOP-TECH-001 · v1.0</p>
      <h3 className="font-semibold">Initialisation d'un projet technologique</h3>
      <p className="text-sm text-slate-300">Modèle vierge A4 · À utiliser pour chaque nouveau projet ou refonte.</p>
    </div></div>
    {availability.isLoading?<p className="text-sm">Vérification du document…</p>:availability.isError?<p role="alert" className="text-sm">Bibliothèque PDF indisponible. <button className="underline" onClick={()=>void availability.refetch()}>Réessayer</button></p>:availability.data?<><div className="flex flex-wrap gap-2">
      <button type="button" className={action} disabled={busy} onClick={()=>void access("open")}><ExternalLink size={16}/> Ouvrir le PDF</button>
      <button type="button" className={action} disabled={busy} onClick={()=>void access("print")}><Printer size={16}/> Imprimer</button>
      <button type="button" className={action} disabled={busy} onClick={()=>void access("download")}><Download size={16}/> Télécharger</button>
    </div><p className="text-xs text-slate-400">Compléter une nouvelle copie, puis joindre le document et les références utiles à ChatGPT pour obtenir une stack adaptée. Ne jamais transmettre de secrets. Si l'impression ne se lance pas, utiliser la commande Imprimer du lecteur PDF.</p></>:<><p className="text-sm text-slate-400">Modèle non publié.</p>{owner&&<label className="block text-sm">Importer une seule fois le PDF vierge original (version 1.0)<input type="file" accept=".pdf,application/pdf" className="mt-2 block max-w-full" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value="";}}/></label>}</>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
