import { describe,it,expect } from "vitest";
import { ledgerTotals,portfolioRows } from "@/components/bizos/headquarters";
import { projectInDomain,projectPlaybooks,projectProfile,type Snapshot } from "@/lib/bizos";
describe("AXIUM HQ real data",()=>{
 it("does not count declared receivables as collected",()=>expect(ledgerTotals([{amount_cents:160000}],[{amount_cents:80000}])).toEqual({declared:160000,collected:80000,outstanding:80000}));
 it("prioritizes blocked projects and derives progress only from linked missions",()=>{
   const p={id:"p",org_id:"o",title:"P",outcome:"",goal_id:null,due_on:null,created_at:""};
   const s={projects:[p,{...p,id:"q",title:"Q"}],tasks:[{id:"1",project_id:"p",status:"done"},{id:"2",project_id:"q",status:"blocked"},{id:"3",project_id:null,status:"done"}]} as unknown as Snapshot;
   const r=portfolioRows(s);
   expect(r.map(x=>[x.project.id,x.total,x.done,x.blocked])).toEqual([["q",1,0,1],["p",1,1,0]]);
 });
});

describe("project qualification",()=>{it("does not silently classify legacy projects",()=>{expect(projectProfile({}).project_state).toBe('unreviewed');expect(projectInDomain({},'growth')).toBe(false);expect(projectInDomain({},'studio')).toBe(false);});it("classifies hybrid projects in both domains and suggests the official playbook",()=>{expect(projectInDomain({project_kind:'hybrid'},'growth')).toBe(true);expect(projectInDomain({project_kind:'hybrid'},'studio')).toBe(true);expect(projectPlaybooks('hybrid')).toEqual(['PB-03']);expect(projectPlaybooks('unclassified')).toEqual([]);});});
