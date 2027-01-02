import { describe,it,expect,vi } from "vitest";
import { safeTrackingDestination,trackedRedirect,type TrackingStore,type TrackingLink } from "@/lib/tracking-redirect";
const link:TrackingLink={id:"link-a",workspace_id:"client-a",destination_url:"https://example.com/landing?keep=1&utm_content=old#contact",utm_source:"google",utm_medium:"cpc",utm_campaign:"fixture",utm_content:null};
const request=new Request("https://track.example.com/r/abc123",{headers:{"user-agent":"fixture","referer":"https://example.org/"}});
function fixture():TrackingStore{
 return {find:vi.fn(async()=>link),record:vi.fn(async()=>{}),reportFailure:vi.fn()};
}
describe("AXIUM tracking boundaries",()=>{
 it.each(["javascript:alert(1)","data:text/html,test","ftp://example.com","https://user:pass@example.com","https://localhost/","http://127.1/","http://2130706433/","http://10.1.1.1/","http://169.254.169.254/","http://192.168.0.1/","http://172.31.0.1/","http://100.64.1.1/","http://[::1]/","http://example.local/","https://example.com/\nfoo"])("rejects unsafe destination %s",raw=>expect(()=>safeTrackingDestination(raw)).toThrow());
 it("accepts HTTPS and legacy HTTP public landing pages",()=>{expect(safeTrackingDestination("https://example.com/").protocol).toBe("https:");expect(safeTrackingDestination("http://example.com/").protocol).toBe("http:");});
 it("records the stored client and redirects with stable UTM and code",async()=>{const store=fixture();const r=await trackedRedirect(request,"abc123",store);expect(r.status).toBe(302);expect(store.record).toHaveBeenCalledExactlyOnceWith({link_id:"link-a",workspace_id:"client-a",user_agent:"fixture",referrer:"https://example.org/"});const u=new URL(r.headers.get("location")!);expect(u.searchParams.get("keep")).toBe("1");expect(u.searchParams.get("utm_campaign")).toBe("fixture");expect(u.searchParams.get("utm_content")).toBeNull();expect(u.searchParams.get("bz")).toBe("abc123");expect(u.hash).toBe("#contact");expect(r.headers.get("cache-control")).toBe("no-store");});
 it("does not truncate a malformed code into another link",async()=>{const store=fixture();expect((await trackedRedirect(request,"a".repeat(33),store)).status).toBe(404);expect(store.find).not.toHaveBeenCalled();});
 it("unknown link records nothing",async()=>{const store=fixture();store.find=vi.fn(async()=>null);expect((await trackedRedirect(request,"unknown",store)).status).toBe(404);expect(store.record).not.toHaveBeenCalled();});
 it("invalid saved destination records nothing",async()=>{const store=fixture();store.find=vi.fn(async()=>({...link,destination_url:"javascript:alert(1)"}));expect((await trackedRedirect(request,"abc123",store)).status).toBe(422);expect(store.record).not.toHaveBeenCalled();});
 it("lookup errors are not mislabeled as missing links",async()=>{const store=fixture();store.find=vi.fn(async()=>{throw Error("database down")});expect((await trackedRedirect(request,"abc123",store)).status).toBe(503);expect(store.reportFailure).toHaveBeenCalledWith("lookup");});
 it("click failure is reported but does not break the client landing page",async()=>{const store=fixture();store.record=vi.fn(async()=>{throw Error("database down")});expect((await trackedRedirect(request,"abc123",store)).status).toBe(302);expect(store.reportFailure).toHaveBeenCalledWith("click");});
});
