"use server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {studyId} from "@/lib/portfolio/projects";

type State={error:string}|null;
export async function addMember(_previous:State,form:FormData):Promise<State>{
  void _previous;
  const client=await createClient();
  const {data,error:authError}=await client.auth.getClaims();
  if(authError||!data?.claims?.sub)redirect("/login");
  let id:string;
  try{id=studyId(form);}catch{return {error:"Invalid Study."};}
  const email=form.get("email");
  if(typeof email!=="string"||!email.trim()||email.length>320)return {error:"Enter an existing BlindStats account email."};
  const {error}=await client.rpc("add_study_member_v1",{p_study_id:id,p_email:email.trim()});
  if(error)return {error:"Unable to add member. Check the account email and your Study permissions."};
  revalidatePath(`/studies/${id}/team`);
  revalidatePath(`/studies/${id}/publications`);
  return {error:""};
}
