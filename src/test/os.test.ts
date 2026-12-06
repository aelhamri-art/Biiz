import { describe, expect, it } from "vitest";
import { canTransition, rankMissions, localDate, dailyFocus, sopSteps, weekBounds, type Mission } from "@/lib/os";
const mission = (id: string, priority: "P0" | "P1" | "P2", due_on: string | null, status: "todo" | "done" | "blocked" = "todo") => ({id, priority, due_on, status, created_at:"2026-12-01T10:00:00Z"});
describe("BIIZ OS priority", () => {
  it("prioritises overdue work and excludes completed and blocked work without changing input", () => {
    const rows = [mission("normal","P0",null),mission("late","P2","2026-12-05"),mission("done","P0","2026-12-01","done"),mission("blocked","P0","2026-12-01","blocked")];
    expect(rankMissions(rows,"2026-12-06").map(x=>x.id)).toEqual(["late","normal"]);
    expect(rows).toHaveLength(4);
  });
  it("uses the Paris date across midnight",()=>expect(localDate(new Date("2026-12-06T23:30:00Z"))).toBe("2026-12-07"));
  it("requires evidence and management approval",()=>{
    expect(canTransition("doing","submitted",false," ","")).toBe(false);
    expect(canTransition("doing","submitted",false,"rapport","")).toBe(true);
    expect(canTransition("submitted","done",false,"rapport","")).toBe(false);
    expect(canTransition("submitted","done",true,"rapport","")).toBe(true);
    expect(canTransition("todo","done",true,"rapport","")).toBe(false);
  });
  it("requires an explicit blocker",()=>{
    expect(canTransition("doing","blocked",false,"","")).toBe(false);
    expect(canTransition("doing","blocked",false,"","accès manquant")).toBe(true);
  });
});

describe("execution planning",()=>{
  const base:Mission={id:"base",org_id:"org",title:"Mission",pole:"Sales",priority:"P1",due_on:null,expected:"Proof",status:"todo",evidence:"",blocker:"",assignee_id:"u",project_id:null,sop_id:null,created_at:"2026-12-01T10:00:00Z"};
  it("respects effort budget, dependencies and assignee",()=>{
    const tasks:Mission[]=[{...base,id:"blocked-by-dependency",priority:"P0",depends_on:"missing",dependency_ready:false},{...base,id:"expensive",priority:"P0",effort_minutes:120},{...base,id:"fit",effort_minutes:45},{...base,id:"other",assignee_id:"v"},{...base,id:"next",effort_minutes:60}];
    expect(dailyFocus(tasks,"2026-12-06","u",90).map(m=>m.id)).toEqual(["fit"]);
  });
  it("normalises procedure lines and uses Monday-to-Sunday weeks",()=>{
    expect(sopSteps(" Step 1\r\n\n Step 2 ")).toEqual(["Step 1","Step 2"]);
    expect(weekBounds("2026-12-06")).toEqual({start:"2026-11-30",end:"2026-12-06"});
  });
});
