// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { emptyProtocol } from "@/lib/protocol/model";
import { normalizeSection, upgradeProtocol } from "@/lib/protocol/structured";
import BlindingWorkflowPage from "./page";

vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));
vi.mock("next/navigation",()=>({notFound:()=>{throw new Error("not found");},redirect:()=>{throw new Error("redirect");}}));
vi.mock("@/components/SignOutButton",()=>({SignOutButton:()=>null}));
vi.mock("@/components/blinding/AnalysisLockWorkspace",()=>({AnalysisLockWorkspace:()=>null}));
vi.mock("@/components/blinding/ResearchPackageWorkspace",()=>({ResearchPackageWorkspace:()=>null,RegisteredPackageVerification:()=>null}));
vi.mock("@/components/blinding/UnblindingWorkspace",()=>({UnblindingWorkspace:()=>null}));
vi.mock("@/components/research-transfer/UnblindingSecretSend",()=>({UnblindingSecretSend:()=>null}));
vi.mock("../../actions",()=>({assignBlindedAnalyst:vi.fn()}));
vi.mock("../actions",()=>({activateBlindingPlan:vi.fn(),authorizeUnblinding:vi.fn(),registerAnalysisLock:vi.fn(),registerBlindingTransformation:vi.fn(),registerUnblindingCompletion:vi.fn(),requestUnblinding:vi.fn(),saveBlindingPlanDraft:vi.fn()}));

const studyId="11111111-1111-4111-8111-111111111111", workflowId="22222222-2222-4222-8222-222222222222", actor="33333333-3333-4333-8333-333333333333";
const admin=["study.manage","membership.manage","capability.manage","blinding.configure"];
const target="Intervention condition identity";
function setup({caps=admin,lifecycle="active",active=false,state="setup",savedTarget="",weak=false,mode="ok",changed=false,protection="managed_at_rest_v1"}: {caps?:string[];lifecycle?:string;active?:boolean;state?:string;savedTarget?:string;weak?:boolean;mode?:string;changed?:boolean;protection?:string}={}) {
  const content=upgradeProtocol(emptyProtocol());
  content.blinding=normalizeSection({...content.blinding,records:[{id:"44444444-4444-4444-8444-444444444444",kind:"protection",name:"PRIVATE NAME",notes:"PRIVATE NOTES",values:{information:target,analysisLock:true,independentAuthorization:true,disclosure:"PRIVATE DISCLOSURE"},extras:[]}]});
  const version=structuredClone(content);
  if(changed) content.blinding.records[0].values.information="Changed target";
  const rpc=vi.fn(async()=>{
    if(mode==="throw") throw new Error("Unavailable");
    if(mode==="denied") return {data:null,error:{code:"42501"}};
    return {data:{archived:false,admin:false,draft:{revision:2,base_version:1,content},versions:[{version:1,content:version}]},error:null};
  });
  const draft={workflow_id:workflowId,study_id:studyId,protection_targets:savedTarget?[savedTarget]:[],protection_rationale:null,require_analysis_lock:!weak,authorization_policy:weak?"self_authorization":"independent",updated_at:"2026-12-15T00:00:00Z"};
  const from=vi.fn((table:string)=>{
    let data:unknown;
    switch(table){
      case "studies":data={id:studyId,name:"Synthetic",file_protection:protection,lifecycle};break;
      case "blinding_workflows":data={id:workflowId,study_id:studyId,state,active_plan_version_id:active?"plan":null};break;
      case "blinding_plan_drafts":data=draft;break;
      case "blinding_plan_versions":data={...draft,id:"plan",version_number:1,warning_acknowledgements:[],activated_at:"2026-12-15T00:00:00Z"};break;
      case "study_capabilities":data=caps.map(capability=>({capability,user_id:actor}));break;
      case "blinding_transformations":data=null;break;
      default:throw new Error(`Unexpected table ${table}`);
    }
    const result={data,error:null};
    const q={select:vi.fn(),eq:vi.fn(),in:vi.fn(),maybeSingle:vi.fn().mockResolvedValue(result),then:(resolve:(value:typeof result)=>unknown)=>Promise.resolve(result).then(resolve)};
    q.select.mockReturnValue(q);q.eq.mockReturnValue(q);q.in.mockReturnValue(q);return q;
  });
  vi.mocked(createClient).mockResolvedValue({auth:{getClaims:vi.fn().mockResolvedValue({data:{claims:{sub:actor}},error:null})},rpc,from} as unknown as Awaited<ReturnType<typeof createClient>>);
  return rpc;
}
async function show(view?:string){render(await BlindingWorkflowPage({params:Promise.resolve({studyId,workflowId}),searchParams:Promise.resolve({view})}));}
afterEach(()=>{cleanup();vi.resetAllMocks();});

describe("Blinding page Protocol integration",()=>{
  it.each(["managed_at_rest_v1","recipient_e2ee_v1"])("uses ghost text and preserves defaults in %s",async protection=>{
    const rpc=setup({protection});await show();
    expect(rpc).toHaveBeenCalledExactlyOnceWith("protocol_get_v1",{p_study_id:studyId});
    expect(screen.getByLabelText("Protection target")).toHaveValue("");
    expect(screen.getByLabelText("Protection target")).toHaveAttribute("placeholder",target);
    expect(screen.getByLabelText("Analysis lock")).toHaveValue("required");
    expect(screen.getByLabelText("Unblinding authorization")).toHaveValue("independent");
    expect(screen.getByText("Protocol version 1: required.")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("PRIVATE");
  });
  it("preserves saved values and shows directional saved-plan warnings from a changed draft",async()=>{
    setup({savedTarget:"Existing wording",weak:true,changed:true});await show("plan");
    expect(screen.getByLabelText("Protection target")).toHaveValue("Existing wording");
    expect(screen.queryByRole("button",{name:"Use Protocol target"})).not.toBeInTheDocument();
    expect(screen.getByLabelText("Analysis lock")).toHaveValue("not_required");
    expect(screen.getByLabelText("Unblinding authorization")).toHaveValue("self_authorization");
    expect(screen.getAllByText(/Saved plan is weaker/)).toHaveLength(2);
    expect(screen.getByText("Saved Protocol draft (revision 2): required. Saved plan is weaker.")).toBeInTheDocument();
  });
  it.each(["denied","throw"])("keeps the ordinary editable form on optional read %s",async mode=>{
    setup({mode});await show();expect(screen.getByLabelText("Protection target")).toHaveAttribute("placeholder","Treatment identity");expect(screen.queryByText(/Protocol version/)).not.toBeInTheDocument();
  });
  it.each([{lifecycle:"archived"},{caps:["protocol.view"]},{caps:["blinding.configure"]},{caps:["blinding.configure","protocol.view","analysis.lock"]},{active:true},{state:"blinded"}])("does not fetch when ineligible %#",async options=>{
    const rpc=setup(options);await show("plan");expect(rpc).not.toHaveBeenCalled();expect(screen.queryByRole("button",{name:"Use Protocol target"})).not.toBeInTheDocument();
  });
  it("does not fetch on the roles view",async()=>{const rpc=setup({savedTarget:"Existing wording"});await show("roles");expect(rpc).not.toHaveBeenCalled();});
  it("does not fetch on the active package view",async()=>{const rpc=setup({active:true});await show("blinding");expect(rpc).not.toHaveBeenCalled();});
});
