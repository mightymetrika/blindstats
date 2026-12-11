import {describe,it,expect,vi,afterEach} from "vitest";
import {mutateProtocol} from "./actions";
import {createClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
import {emptyProtocol} from "@/lib/protocol/model";
import {upgradeProtocol,normalizeSection} from "@/lib/protocol/structured";
vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
const studyId="11111111-1111-4111-8111-111111111111";
function mock(data:unknown,error:unknown=null){
 const rpc=vi.fn().mockResolvedValue({data,error});
 vi.mocked(createClient).mockResolvedValue({auth:{getClaims:vi.fn().mockResolvedValue({data:{claims:{sub:"actor"}},error:null})},rpc} as unknown as Awaited<ReturnType<typeof createClient>>);
 return rpc;
}
const document=()=>{const p=upgradeProtocol(emptyProtocol());p.background=normalizeSection({...p.background,fields:{rationale:"Synthetic rationale"}});return p;};
afterEach(()=>vi.resetAllMocks());
describe("protocol save revision contract",()=>{
 it("returns the server revision rather than predicting it",async()=>{const rpc=mock(8);const content=document();expect(await mutateProtocol(studyId,{kind:"save",revision:7,content})).toEqual({ok:true,revision:8});expect(rpc).toHaveBeenCalledWith("protocol_save_v2",{p_study_id:studyId,p_revision:7,p_content:content});expect(revalidatePath).toHaveBeenCalledWith(`/studies/${studyId}/protocol`);});
 it("preserves explicit stale-save rejection",async()=>{mock(null,{code:"40001"});expect(await mutateProtocol(studyId,{kind:"save",revision:7,content:document()})).toMatchObject({ok:false,message:expect.stringContaining("changed")});expect(revalidatePath).not.toHaveBeenCalled();});
 it("does not claim success when the save revision is unavailable",async()=>{mock(null);expect(await mutateProtocol(studyId,{kind:"save",revision:7,content:document()})).toMatchObject({ok:false,message:expect.stringContaining("Reload")});});
});
