import {describe,it,expect,vi,afterEach} from "vitest";
import {createClient} from "@/lib/supabase/server";
import {GET} from "./route";
import type {Workspace} from "@/lib/protocol/model";
vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));
const studyId="11111111-1111-4111-8111-111111111111";
const args={params:Promise.resolve({studyId})};
const request=(format:string)=>new Request(`https://example.invalid/studies/${studyId}/protocol/export?format=${format}`);
const w:Workspace={draft:null,versions:[],events:[],observations:[],members:[],admin:false,edit:false,archived:false,study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-11"};
function mock(signedIn:boolean,error:unknown=null){
 const rpc=vi.fn().mockResolvedValue({data:error?null:w,error});
 vi.mocked(createClient).mockResolvedValue({auth:{getClaims:vi.fn().mockResolvedValue({data:{claims:signedIn?{sub:"actor"}:{}},error:null})},rpc} as unknown as Awaited<ReturnType<typeof createClient>>);
 return rpc;
}
afterEach(()=>{vi.resetAllMocks();});
describe("protocol export route",()=>{
 it("requires current authentication before loading data",async()=>{const rpc=mock(false);expect((await GET(request("json"),args)).status).toBe(401);expect(rpc).not.toHaveBeenCalled();});
 it("rechecks server permission for each download",async()=>{const rpc=mock(true,{code:"42501"});const response=await GET(request("json"),args);expect(response.status).toBe(404);expect(rpc).toHaveBeenCalledWith("protocol_get_v1",{p_study_id:studyId});expect(await response.text()).not.toContain("Synthetic");});
 it("rejects missing report selection and never falls back to another snapshot",async()=>{const rpc=mock(true);expect((await GET(request("report"),args)).status).toBe(400);expect(rpc).not.toHaveBeenCalled();expect((await GET(request("report&version=1"),args)).status).toBe(404);});
 it("returns a private no-store attachment",async()=>{mock(true);const response=await GET(request("md"),args);expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("private, no-store");expect(response.headers.get("Content-Disposition")).toContain("attachment");expect(await response.text()).toContain("Research protocol");});
});
