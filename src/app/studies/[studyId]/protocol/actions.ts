"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { SECTIONS, type Protocol } from "@/lib/protocol/model";

import { structuredError } from "@/lib/protocol/structured";

export type Result = {ok:true; revision?:number} | {ok:false; message:string};
type Operation = {kind:"save";revision:number;content:Protocol} | {kind:"commit";revision:number;reason:string} | {kind:"record";eventKind:"deviation"|"milestone";title:string;detail:string;occurredOn:string|null;version:number|null} | {kind:"access";userId:string;access:"none"|"reader"|"editor"};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function mutateProtocol(studyId:string, operation:Operation):Promise<Result> {
  if(!uuid.test(studyId)) return {ok:false,message:"Invalid Study."};
  const client=await createClient();
  const claims=await client.auth.getClaims();
  if(claims.error || !claims.data?.claims?.sub) return {ok:false,message:"Sign in again to continue."};
  const base={p_study_id:studyId};
  let rpc:string; let args:Record<string,unknown>;
  switch(operation.kind){
    case "save":
      {const error=structuredError(operation.content,SECTIONS);if(error)return {ok:false,message:error};}
      rpc="protocol_save_v2";args={...base,p_revision:operation.revision,p_content:operation.content};break;
    case "commit":rpc="protocol_commit_v1";args={...base,p_revision:operation.revision,p_reason:operation.reason};break;
    case "record":rpc="protocol_record_v1";args={...base,p_kind:operation.eventKind,p_title:operation.title,p_detail:operation.detail,p_occurred_on:operation.occurredOn,p_version:operation.version};break;
    case "access":rpc="protocol_set_access_v1";args={...base,p_user_id:operation.userId,p_access:operation.access};break;
    default:return {ok:false,message:"Unknown protocol operation."};
  }
  const {data,error}=await client.rpc(rpc,args);
  if(error){
    if(error.code==="42501") return {ok:false,message:"You no longer have permission to perform this action."};
    if(error.code==="40001") return {ok:false,message:"The saved draft changed. Copy your unsaved text if needed, then reload the page before continuing."};
    if(error.code==="22023") return {ok:false,message:error.message};
    return {ok:false,message:"Unable to complete the protocol action. Refresh and try again."};
  }
  revalidatePath(`/studies/${studyId}/protocol`);
  if(operation.kind==="save"){
    if(typeof data!=="number"||!Number.isInteger(data)||data<1) return {ok:false,message:"The save response was unavailable. Reload before retrying."};
    return {ok:true,revision:data};
  }
  return {ok:true};
}
