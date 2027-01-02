/** Public tracking only. Validate at both write and redirect boundaries.
 * No server-side network request is performed to the destination.
 */
export function safeTrackingDestination(raw:string): URL {
  if(typeof raw!=="string"||raw.trim().length>4096||/[\u0000-\u001f\u007f]/.test(raw))throw Error("invalid_destination");
  const url=new URL(raw.trim());
  if(!["https:","http:"].includes(url.protocol)||url.username||url.password||!url.hostname)throw Error("invalid_destination");
  // These destinations are not public landing pages. WHATWG URL normalizes
  // unusual numeric IPv4 spellings before this check.
  const h=url.hostname.toLowerCase().replace(/\.$/,"");
  if(h==="localhost"||h.endsWith(".localhost")||h.endsWith(".local")||h.endsWith(".internal")||!h.includes(".")||h.startsWith("["))throw Error("invalid_destination");
  const ip=h.split(".").map(Number);
  if(ip.length===4&&ip.every(n=>Number.isInteger(n)&&n>=0&&n<=255)){
    const [a,b]=ip;
    if(a===0||a===10||a===127||a===169&&b===254||a===172&&b!>=16&&b!<=31||a===192&&b===168||a===100&&b!>=64&&b!<=127||a!>=224)throw Error("invalid_destination");
  }
  return url;
}
export type TrackingLink={id:string;workspace_id:string;destination_url:string;utm_source:string;utm_medium:string;utm_campaign:string;utm_content:string|null};
export type ClickRecord={link_id:string;workspace_id:string;user_agent:string|null;referrer:string|null};
export type TrackingStore={find:(code:string)=>Promise<TrackingLink|null>;record:(click:ClickRecord)=>Promise<void>;reportFailure:(stage:"lookup"|"click")=>void};
const noStore={"Cache-Control":"no-store"};
export async function trackedRedirect(request:Request,code:string,store:TrackingStore):Promise<Response>{
  if(!/^[A-Za-z0-9_-]{1,32}$/.test(code))return new Response("Lien introuvable",{status:404,headers:noStore});
  let link:TrackingLink|null;
  try{link=await store.find(code);}catch{store.reportFailure("lookup");return new Response("Service temporairement indisponible",{status:503,headers:noStore});}
  if(!link)return new Response("Lien introuvable",{status:404,headers:noStore});
  let url:URL;
  try{url=safeTrackingDestination(link.destination_url);}catch{return new Response("Destination non autorisée",{status:422,headers:noStore});}
  url.searchParams.set("utm_source",link.utm_source);
  url.searchParams.set("utm_medium",link.utm_medium);
  url.searchParams.set("utm_campaign",link.utm_campaign);
  if(link.utm_content)url.searchParams.set("utm_content",link.utm_content);else url.searchParams.delete("utm_content");
  url.searchParams.set("bz",code);
  try{await store.record({link_id:link.id,workspace_id:link.workspace_id,user_agent:request.headers.get("user-agent")?.slice(0,300)??null,referrer:request.headers.get("referer")?.slice(0,300)??null});}
  catch{store.reportFailure("click");}
  // Preserve conversion even when measurement is degraded. Never claim a
  // recorded click on failure; a server error is emitted separately.
  return new Response(null,{status:302,headers:{...noStore,Location:url.toString()}});
}
