// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import CollectionPage from "./page";
import type { ComponentProps } from "react";
import type { CollectionWorkspace } from "@/components/collection/CollectionWorkspace";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({createClient:vi.fn()}));
vi.mock("@/components/SignOutButton", () => ({SignOutButton:()=>null}));
vi.mock("@/lib/collection/ai", () => ({aiConfig:()=>null}));
vi.mock("@/components/collection/CollectionWorkspace", () => ({CollectionWorkspace:(props:ComponentProps<typeof CollectionWorkspace>)=>{capture(props);return <div>Workspace</div>;}}));
vi.mock("next/navigation", () => ({notFound:()=>{throw new Error("not found");},redirect:()=>{throw new Error("redirect");}}));
const studyId = "11111111-1111-4111-8111-111111111111", actor = "22222222-2222-4222-8222-222222222222";
const adminCaps = ["study.manage","membership.manage","capability.manage"];
const projection = {admin:true,archived:false,draft:{revision:1,base_version:0,content:{design:{status:"specified",records:[{kind:"unit",name:"Participant",notes:"PRIVATE NOTE",id:"PRIVATE ID"}]},collection:{status:"specified",records:[{kind:"occasion",name:"Baseline"},{kind:"instrument",name:"Outcome"}]}}},versions:[],members:["PRIVATE MEMBER"],events:["PRIVATE EVENT"]};
function setup({caps=adminCaps,archived=false,unsupported=false,missing=false,mode="success",unitResult=null}:{caps?:string[];archived?:boolean;unsupported?:boolean;missing?:boolean;mode?:string;unitResult?:unknown}={}) {
  const rpc = vi.fn(async (name:string) => {
    if(name === "protocol_get_v1") {
      if(mode === "throw") throw new Error("Unavailable");
      if(mode === "denied") return {data:null,error:{code:"42501"}};
      return {data:mode === "empty" ? null : mode === "archived" ? {...projection,archived:true} : mode === "notAdmin" ? {...projection,admin:false} : projection,error:null};
    }
    if(name==="research_units_overview_v2") return {data:unitResult,error:null};
    if(["collection_list_v1","collection_list_drafts_v1","collection_my_tasks_v1"].includes(name)) return {data:[],error:null};
    throw new Error(`Unexpected RPC ${name}`);
  });
  const from = vi.fn((table:string) => {
    const result = {data:table === "studies" ? missing ? null : {id:studyId,name:"Synthetic",lifecycle:archived ? "archived" : "active",file_protection:unsupported ? "recipient_only_v1" : "managed_at_rest_v1"} : caps.map(capability=>({capability})),error:null};
    const query = {select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn().mockResolvedValue(result),then:(resolve:(value:typeof result)=>unknown)=>Promise.resolve(result).then(resolve)};
    query.select.mockReturnValue(query);query.eq.mockReturnValue(query);return query;
  });
  vi.mocked(createClient).mockResolvedValue({auth:{getClaims:vi.fn().mockResolvedValue({data:{claims:{sub:actor}},error:null})},rpc,from} as unknown as Awaited<ReturnType<typeof createClient>>);
  return rpc;
}
async function show() { render(await CollectionPage({params:Promise.resolve({studyId})})); }
afterEach(()=>{cleanup();vi.resetAllMocks();});
describe("Collection Protocol source routing",()=>{
  it("reads the authorized Study once and passes only the narrow label projection",async()=>{
    const rpc = setup(); await show(); expect(screen.getByText("Workspace")).toBeInTheDocument();
    expect(rpc.mock.calls.filter(c=>c[0]==="protocol_get_v1")).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("protocol_get_v1",{p_study_id:studyId});
    const props = capture.mock.calls[0][0];
    expect(props.protocolDefaults).toEqual({source:{kind:"draft",revision:1,baseVersion:0},unitTypes:["Participant"],occasionLabels:["Baseline"],instrumentTitles:["Outcome"]});
    expect(JSON.stringify(props)).not.toContain("PRIVATE");
  });
  it.each(["denied","throw","empty","archived","notAdmin"])("preserves ordinary Collection on optional source %s",async mode=>{
    setup({mode});await show();expect(screen.getByText("Workspace")).toBeInTheDocument();expect(capture.mock.calls[0][0].protocolDefaults).toBeNull();
  });
  it.each([{archived:true},{caps:["collection.enter"]},{caps:[...adminCaps,"analysis.lock"]},{unsupported:true}])("does not fetch the Protocol for %j",async options=>{
    const rpc=setup(options);await show();expect(rpc.mock.calls.map(c=>c[0])).not.toContain("protocol_get_v1");
    if(!("unsupported" in options && options.unsupported)) expect(capture.mock.calls[0][0].protocolDefaults).toBeNull();
    else expect(capture).not.toHaveBeenCalled();
  });
  it("does not fetch for an invisible Study",async()=>{const rpc=setup({missing:true});await expect(show()).rejects.toThrow("not found");expect(rpc).not.toHaveBeenCalled();});
});

describe("v65 exact Collection unit handoff",()=>{
  const unit="33333333-3333-4333-8333-333333333333";
  const selected={id:unit,research_id:"P001",unit_type:"Participant",parent_id:null};
  async function visit(requested: string) {render(await CollectionPage({params:Promise.resolve({studyId}),searchParams:Promise.resolve({unit:requested})}));}
  it("loads an authorized exact unit even outside the first list page",async()=>{
    const rpc=setup({unitResult:{selected:{...selected,privateField:"do not project"}}});
    await visit(unit);
    expect(rpc).toHaveBeenCalledWith("research_units_overview_v2",{p_study_id:studyId,p_query:"",p_progress:"all",p_offset:0,p_unit_id:unit,p_task_offset:0,p_focus:"",p_phase:"all",p_parent:null,p_type:""});
    expect(capture.mock.calls[0][0].initialUnit).toEqual(selected);
    expect(capture.mock.calls[0][0].unitUnavailable).toBe(false);
  });
  it("does not substitute a different unit",async()=>{
    setup({unitResult:{selected:{...selected,id:actor}}});await visit(unit);
    expect(capture.mock.calls[0][0].initialUnit).toBeNull();
    expect(capture.mock.calls[0][0].unitUnavailable).toBe(true);
  });
  it.each([{caps:["collection.enter"]},{archived:true},{unsupported:true}])("does not fetch a unit where the handoff is unavailable: %j",async options=>{
    const rpc=setup(options);await visit(unit);
    expect(rpc.mock.calls.map(c=>c[0])).not.toContain("research_units_overview_v2");
  });
  it("does not fetch an invalid unit identifier",async()=>{
    const rpc=setup();await visit("bad");expect(rpc.mock.calls.map(c=>c[0])).not.toContain("research_units_overview_v2");
  });
});
