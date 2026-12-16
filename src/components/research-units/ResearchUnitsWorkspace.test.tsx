// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResearchUnitsWorkspace } from "./ResearchUnitsWorkspace";
import { parseFilters, type Overview } from "@/lib/research-units/model";
const {rpc,push,refresh}=vi.hoisted(()=>({rpc:vi.fn(),push:vi.fn(),refresh:vi.fn()}));
vi.mock("@/lib/supabase/client",()=>({createClient:()=>({rpc})}));
vi.mock("next/navigation",()=>({useRouter:()=>({push,refresh})}));
const id="11111111-1111-4111-8111-111111111111";
const parent="22222222-2222-4222-8222-222222222222";
const unit={id,research_id:"P001",unit_type:"Participant",parent_id:parent,parent_research_id:"School-1",created_at:"2026-12-16T10:00:00Z",scheduled_count:2,recorded_count:1};
const overview:Overview={totals:{units:101,scheduled:103,recorded:85},matched:101,units:[unit],selected:unit,tasks:[{id:"task1",occasion:"Baseline",title:"Outcome",instrument_version:1,revision:2,created_at:"2026-12-16T10:00:00Z"},{id:"task2",occasion:"Follow-up",title:"Outcome",instrument_version:1,revision:0,created_at:"2026-12-16T10:00:00Z"}]};
function show(archived=false){return render(<ResearchUnitsWorkspace studyId="study" archived={archived} overview={overview} filters={parseFilters({unit:id})} recommendations={null}/>);}
afterEach(()=>{cleanup();vi.resetAllMocks();});
describe("Study research unit workspace",()=>{
  it("shows authoritative totals, parent and distinct task states without writes",()=>{
    show();expect(screen.getByText("101",{exact:true})).toBeVisible();expect(screen.getByText("103",{exact:true})).toBeVisible();expect(screen.getByText("85",{exact:true})).toBeVisible();
    expect(screen.getAllByRole("link",{name:"School-1"})).toHaveLength(2);
    expect(screen.getByText("Response recorded (revision 2)")).toBeVisible();expect(screen.getByText("No response recorded")).toBeVisible();
    expect(screen.getAllByRole("link",{name:"Open task"})[0]).toHaveAttribute("href","/studies/study/collection?task=task1#collection-task");
    expect(screen.getByRole("link",{name:"Next units"})).toHaveAttribute("href",expect.stringContaining("offset=50"));expect(rpc).not.toHaveBeenCalled();
  });
  it("uses the same registration RPC and parent UUID as Collection",async()=>{
    rpc.mockResolvedValue({data:id,error:null});show();fireEvent.click(screen.getByRole("button",{name:"Use as parent"}));
    expect(screen.getByText("Parent unit: P001")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Pseudonymous research ID"),{target:{value:"P002"}});fireEvent.change(screen.getByLabelText("Unit type"),{target:{value:"Specimen"}});
    fireEvent.submit(screen.getByLabelText("Pseudonymous research ID").closest("form")!);
    await waitFor(()=>expect(rpc).toHaveBeenCalledExactlyOnceWith("collection_register_unit_v1",{p_study_id:"study",p_research_id:"P002",p_unit_type:"Specimen",p_parent_id:id}));
    await waitFor(()=>expect(refresh).toHaveBeenCalled());expect(push).toHaveBeenCalledWith(expect.stringContaining(`unit=${id}`));
  });
  it("retains input after a registration failure",async()=>{
    rpc.mockResolvedValue({data:null,error:{code:"P0001",message:"Conflicting research identifier"}});show();fireEvent.click(screen.getByRole("button",{name:"Register research unit"}));
    fireEvent.change(screen.getByLabelText("Pseudonymous research ID"),{target:{value:"P002"}});fireEvent.change(screen.getByLabelText("Unit type"),{target:{value:"Participant"}});fireEvent.submit(screen.getByLabelText("Pseudonymous research ID").closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Conflicting research identifier");expect(screen.getByLabelText("Pseudonymous research ID")).toHaveValue("P002");expect(refresh).not.toHaveBeenCalled();
  });
  it("searches by URL without a write and retains Study-wide totals",()=>{
    show();fireEvent.change(screen.getByLabelText("Search ID or unit type"),{target:{value:"school"}});fireEvent.change(screen.getByLabelText("Assessment activity"),{target:{value:"unrecorded"}});fireEvent.submit(screen.getByLabelText("Search ID or unit type").closest("form")!);
    expect(push).toHaveBeenCalledWith("/studies/study/research-units?q=school&progress=unrecorded");expect(rpc).not.toHaveBeenCalled();
  });
  it("initializes a single Protocol unit type without a write and preserves researcher edits",()=>{
    render(<ResearchUnitsWorkspace studyId="study" archived={false} overview={overview} filters={parseFilters({})} recommendations={{source:{kind:"committed",version:1},unitTypes:["School"],occasionLabels:[],instrumentTitles:[]}}/>);
    fireEvent.click(screen.getByRole("button",{name:"Register research unit"}));
    expect(screen.getByLabelText("Unit type")).toHaveValue("School");fireEvent.change(screen.getByLabelText("Unit type"),{target:{value:"Classroom"}});
    fireEvent.click(screen.getByRole("button",{name:"Refresh"}));expect(screen.getByLabelText("Unit type")).toHaveValue("Classroom");expect(rpc).not.toHaveBeenCalled();
  });
  it("does not offer registration or parent selection in archived Studies",()=>{
    show(true);expect(screen.queryByRole("button",{name:"Register research unit"})).not.toBeInTheDocument();expect(screen.queryByRole("button",{name:"Use as parent"})).not.toBeInTheDocument();expect(within(screen.getByRole("table")).getByText("P001")).toBeVisible();expect(rpc).not.toHaveBeenCalled();
  });
});
