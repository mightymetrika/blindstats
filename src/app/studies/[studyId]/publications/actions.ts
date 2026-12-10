"use server";

import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {projectInput,submissionInput,decisionInput,studyId} from "@/lib/portfolio/projects";
import {itemId} from "@/lib/portfolio/model";

type State={error:string}|null;
async function clientForActor(){
  const client=await createClient();
  const {data,error}=await client.auth.getClaims();
  if(error||!data?.claims?.sub) redirect("/login");
  return client;
}
function fail(e:unknown):State{return {error:e instanceof Error?e.message:"Check the supplied information."};}
function saved(id:string){
  revalidatePath(`/studies/${id}/publications`);
  revalidatePath("/projects/[slug]","page");
  revalidatePath("/profile/[username]","page");
  revalidatePath("/profile");
  redirect(`/studies/${id}/publications?saved=1`);
}
export async function saveProject(_previous:State,form:FormData):Promise<State>{
  void _previous;
  const client=await clientForActor();
  let input:ReturnType<typeof projectInput>;
  try{input=projectInput(form);}catch(e){return fail(e);}
  const {error}=await client.rpc("save_study_public_project_v1",input);
  if(error)return {error:error.code==="23505"?"That project address is unavailable.":"Unable to save the project. Check your permissions, address and Study status."};
  saved(input.p_study_id);return null;
}
export async function submitPublication(_previous:State,form:FormData):Promise<State>{
  void _previous;
  const client=await clientForActor();
  let input:ReturnType<typeof submissionInput>;
  try{input=submissionInput(form);}catch(e){return fail(e);}
  const {error}=await client.rpc("submit_study_publication_v1",input);
  if(error)return {error:"Unable to submit. Check your permissions, Study status and publication history (maximum 200 versions)."};
  saved(input.p_study_id);return null;
}
export async function decidePublication(_previous:State,form:FormData):Promise<State>{
  void _previous;
  const client=await clientForActor();
  let input:ReturnType<typeof decisionInput>;
  try{input=decisionInput(form);}catch(e){return fail(e);}
  const {error}=await client.rpc("decide_study_publication_v1",input);
  if(error)return {error:"Unable to apply this decision. Refresh and check the publication status and contributor memberships."};
  saved(input.p_study_id);return null;
}
export async function changeManager(_previous:State,form:FormData):Promise<State>{
  void _previous;
  const client=await clientForActor();
  let id:string,user:string;
  try{id=studyId(form);user=itemId(form.get("user_id"));}catch(e){return fail(e);}
  const grant=form.get("grant");
  if(grant!=="true"&&grant!=="false")return {error:"Invalid permission change."};
  const {error}=await client.rpc("set_study_disclosure_manager_v1",{p_study_id:id,p_user_id:user,p_grant:grant==="true"});
  if(error)return {error:"Unable to update disclosure authority."};
  saved(id);return null;
}
