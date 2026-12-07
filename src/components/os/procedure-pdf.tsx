import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Download, Printer, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const filename = "tech-001-v1.pdf";
const displayName = "AXIUM_SOP-TECH-001_Initialisation_projet.pdf";
const bucket = supabase.storage.from("os-procedure-pdfs");
const action = "inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2.5 text-sm disabled:opacity-50";

export function ProcedurePdf({ orgId, owner }: {orgId:string; owner:boolean}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const path = orgId + "/" + filename;
  const availability = useQuery({queryKey:["os-procedure-pdf",orgId],queryFn:async()=>{
    const {data,error} = await bucket.list(orgId,{search:filename});
    if(error) throw error;
    return (data ?? []).some(f=>f.name===filename);
  }});
  async function upload(file: File) {
    setBusy(true);setError("");
    try {
      if(file.size>5*1024*1024 || await file.slice(0,5).text()!=="%PDF-") throw new Error("Sélectionnez le PDF original, 5 Mo maximum.");
      const {error}=await bucket.upload(path,file,{contentType:"application/pdf",upsert:false});
      if(error)throw error;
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
      const {data,error}=await bucket.download(path);
      if(error||!data)throw error??new Error("PDF indisponible.");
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
