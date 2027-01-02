import { describe,it,expect,vi } from "vitest";
import { render,screen,fireEvent } from "@testing-library/react";
import type { ProjectOperationsData, ProjectTrackingData } from "@/components/bizos/backend";
vi.mock("@/components/marketing/campagnes",()=>({CampagnesPanel:()=>null}));
vi.mock("@/components/tracking/contenus",()=>({ContenusPanel:()=>null}));
vi.mock("@/components/tracking/calendrier",()=>({CalendrierPanel:()=>null}));
vi.mock("@/components/marketing/use-marketing",()=>({useMarketing:()=>({})}));
import { selectGrowthWorkspace,GrowthObservations } from "@/components/bizos/project-growth";
const spaces: ProjectTrackingData["sources"]=[
  {id:"a",label:"Identical label",workspace_id:"workspace-a",campaigns:[]},
  {id:"b",label:"Identical label",workspace_id:"workspace-b",campaigns:[]}
];
describe("AXIUM Growth exact project binding",()=>{
  it("does not pick an ambiguous workspace by name",()=>{
    expect(selectGrowthWorkspace(spaces,"")).toBeNull();
    expect(selectGrowthWorkspace(spaces,"Identical label")).toBeNull();
    expect(selectGrowthWorkspace(spaces,"b")?.workspace_id).toBe("workspace-b");
  });
  it("accepts a unique authorized workspace but not a revoked selection",()=>{
    expect(selectGrowthWorkspace(spaces.slice(0,1),"")?.id).toBe("a");
    expect(selectGrowthWorkspace(spaces.slice(0,1),"b")).toBeNull();
    expect(selectGrowthWorkspace([],"a")).toBeNull();
  });
});
describe("AXIUM Growth observed metrics",()=>{
  it("does not interpret missing observations as zero performance",()=>{
    render(<GrowthObservations data={{sources:[],activity:[]}}/>);
    expect(screen.getByText(/Performance inconnue/)).toBeInTheDocument();
  });
  it("preserves observed zero, unavailable values, units, periods and proof",()=>{
    const data:ProjectOperationsData={sources:[],activity:[{
      id:"o1",source_id:"s1",mandate_id:null,kind:"performance",title:"Observed period",body:"Observation",evidence_ref:"proof:1",
      period_start:"2026-12-01",period_end:"2026-12-31",metrics:{clicks:{value:0,unit:"clics"},revenue:{value:null,unit:"EUR"}},
      reason:"recorded",request_key:"key1",recorded_by:"actor",recorded_at:"2027-01-02T09:00:00Z"
    }]};
    render(<GrowthObservations data={data}/>);
    expect(screen.getByText("0 clics")).toBeInTheDocument();
    expect(screen.getByText("Indisponible")).toBeInTheDocument();
    expect(screen.getByText(/2026-12-01 – 2026-12-31/)).toBeInTheDocument();
    expect(screen.getByText("Preuve : proof:1")).toBeInTheDocument();
  });
});
