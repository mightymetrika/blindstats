// @vitest-environment jsdom
import {afterEach, expect, it, vi} from "vitest";
import {cleanup,render,screen} from "@testing-library/react";
import {createClient} from "@/lib/supabase/server";
import ProtocolPage from "./page";

vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));
vi.mock("@/components/SignOutButton",()=>({SignOutButton:()=>null}));
vi.mock("@/components/protocol/ProtocolWorkspace",()=>({
  ProtocolWorkspace:({initial,suggestions}:{initial:unknown;suggestions?:unknown})=>
    <><div data-testid="base">{JSON.stringify(initial)}</div><div data-testid="names">{JSON.stringify(suggestions)}</div></>
}));
const studyId="11111111-1111-4111-8111-111111111111";
const admin={admin:true,edit:true,archived:false,protection:"managed_at_rest_v1",study_name:"Synthetic"};
afterEach(()=>{cleanup();vi.resetAllMocks();});
async function open(workspace:typeof admin,mode="ok"){
  const rpc=vi.fn(async(name:string)=>{
    if(name==="protocol_get_v1")return {data:{...workspace}};
    if(name==="protocol_authoring_members_v1")return {data:[]};
    if(mode==="offline")throw new Error("offline");
    const data={unit:["School"],occasion:[],instrument:[]};
    return {data,error:mode==="denied"?{code:"42501"}:null};
  });
  vi.mocked(createClient).mockResolvedValue({auth:{getClaims:async()=>({data:{claims:{sub:"synthetic"}}})},rpc} as unknown as Awaited<ReturnType<typeof createClient>>);
  render(await ProtocolPage({params:Promise.resolve({studyId})}));
  return rpc;
}
it("uses the current Study and keeps suggestions out of the Protocol workspace data",async()=>{
  const rpc=await open(admin);
  expect(rpc).toHaveBeenCalledWith("protocol_collection_names_v1",{p_study_id:studyId});
  expect(screen.getByTestId("names").textContent).toContain("School");
  expect(screen.getByTestId("base").textContent).not.toContain("School");
});
it.each([{admin:false},{edit:false},{archived:true},{protection:"recipient_e2ee_v1"}])("skips operational lookup for %o",async change=>{
  const rpc=await open({...admin,...change});
  expect(rpc.mock.calls.map(call=>call[0])).not.toContain("protocol_collection_names_v1");
  expect(screen.getByTestId("names").textContent).toBe("");
});
it.each(["denied","offline"])("preserves ordinary editing on %s",async mode=>{
  await open(admin,mode);
  expect(screen.getByTestId("names").textContent).toBe("");
  expect(screen.getByTestId("base").textContent).toContain("Synthetic");
});
