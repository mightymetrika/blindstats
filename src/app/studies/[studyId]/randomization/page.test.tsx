// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import RandomizationPage from "./page";
import type { ComponentProps } from "react";
import type { RandomizationWorkspace } from "@/components/randomization/RandomizationWorkspace";
const capture=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));
vi.mock("@/components/SignOutButton",()=>({SignOutButton:()=>null}));
vi.mock("@/components/randomization/RandomizationWorkspace",()=>({RandomizationWorkspace:(props:ComponentProps<typeof RandomizationWorkspace>)=>{capture(props);return <div>Workspace</div>;}}));
vi.mock("next/navigation",()=>({notFound:()=>{throw new Error("not found");},redirect:()=>{throw new Error("redirect");}}));
const studyId="11111111-1111-4111-8111-111111111111",actor="22222222-2222-4222-8222-222222222222";
const projection={source:{kind:"committed",version:1},assignment:{id:"33333333-3333-4333-8333-333333333333",method:["independent"],destinations:[],strata:[],hasOtherDestinations:false,ratio:null}};
function setup({caps=["randomization.configure"],archived=false,active=false,denied=false,noSource=false,missing=false}:{caps?:string[];archived?:boolean;active?:boolean;denied?:boolean;noSource?:boolean;missing?:boolean}={}) {
  const rpc=vi.fn(async (name:string)=>{
    if(name==="get_randomization_workflow_v1")return {data:active?{workflowId:studyId}:null,error:null};
    if(name==="get_randomization_protocol_provenance_v1")return {data:denied?null:{source:projection.source,assignmentId:projection.assignment.id,mappingVersion:"blindstats.protocol.randomization.v1",mapped:{method:"independent"}},error:null};
    if(name==="protocol_randomization_defaults_v1")return {data:denied||noSource?null:projection,error:denied?{code:"42501"}:null};
    throw new Error(`Unexpected RPC ${name}`);
  });
  const from=vi.fn((table:string)=>{
    const result={data:table==="studies"?(missing?null:{id:studyId,name:"Synthetic",lifecycle:archived?"archived":"active"}):caps.map(capability=>({capability})),error:null};
    const query={select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn().mockResolvedValue(result),then:(resolve:(value:typeof result)=>unknown)=>Promise.resolve(result).then(resolve)};
    query.select.mockReturnValue(query);query.eq.mockReturnValue(query);return query;
  });
  vi.mocked(createClient).mockResolvedValue({auth:{getClaims:vi.fn().mockResolvedValue({data:{claims:{sub:actor}},error:null})},rpc,from} as unknown as Awaited<ReturnType<typeof createClient>>);
  return rpc;
}
async function show(){render(await RandomizationPage({params:Promise.resolve({studyId}),searchParams:Promise.resolve({})}));expect(screen.getByText("Workspace")).toBeInTheDocument();}
afterEach(()=>{cleanup();vi.resetAllMocks();vi.unstubAllEnvs();});
describe("Random Assignment Protocol source routing",()=>{
  it("requests only the narrow source for the current Study and passes form values and a signed reference, not the projection",async()=>{
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","server-test-key");const rpc=setup();await show();
    expect(rpc).toHaveBeenCalledWith("protocol_randomization_defaults_v1",{p_study_id:studyId});
    const props=capture.mock.calls[0][0];expect(props.initialPlan.method).toBe("independent");expect(props).not.toHaveProperty("source");expect(JSON.stringify(props)).not.toContain(projection.assignment.id);expect(props.protocolReference).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);expect(props.planProvenance).toBeNull();
  });
  it.each([{archived:true},{active:true},{caps:["randomization.review"]}])("does not fetch Protocol information for ineligible form state %j",async options=>{
    const rpc=setup(options);await show();expect(rpc.mock.calls.map(c=>c[0])).not.toContain("protocol_randomization_defaults_v1");expect(capture.mock.calls[0][0].initialPlan).toBeUndefined();
  });
  it.each([{denied:true},{noSource:true}])("leaves ordinary defaults for unavailable optional source %j",async options=>{
    setup(options);await show();expect(capture.mock.calls[0][0].initialPlan).toBeUndefined();
  });
  it("requests the separate provenance read only for an activated configurator",async()=>{
    const rpc=setup({active:true});await show();
    expect(rpc).toHaveBeenCalledWith("get_randomization_protocol_provenance_v1",{p_study_id:studyId});
    expect(capture.mock.calls[0][0].planProvenance.source).toEqual(projection.source);
  });
  it("does not send provenance for a denied configurator",async()=>{
    setup({active:true,denied:true});await show();expect(capture.mock.calls[0][0].planProvenance).toBeNull();
  });
  it("does not fetch provenance for an ordinary reviewer",async()=>{
    const rpc=setup({active:true,caps:["randomization.review"]});await show();
    expect(rpc.mock.calls.map(c=>c[0])).not.toContain("get_randomization_protocol_provenance_v1");
  });
  it("does not read source information for an invisible Study",async()=>{
    const rpc=setup({missing:true});await expect(show()).rejects.toThrow("not found");expect(rpc).not.toHaveBeenCalled();
  });
});
