import { createClient } from "@/lib/supabase/server";
import { exportProtocol } from "@/lib/protocol/export";
import type { Workspace } from "@/lib/protocol/model";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{studyId:string}>}) {
  const {studyId}=await params;
  const format=new URL(request.url).searchParams.get("format");
  const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studyId) || (format!=="md"&&format!=="json")) return new Response("Invalid request",{status:400,headers});
  const client=await createClient();
  const claims=await client.auth.getClaims();
  if(claims.error || !claims.data?.claims?.sub) return new Response("Sign in required",{status:401,headers});
  const {data,error}=await client.rpc("protocol_get_v1",{p_study_id:studyId});
  if(error?.code==="42501") return new Response("Not found",{status:404,headers});
  if(error||!data) return new Response("Unable to export protocol",{status:500,headers});
  return new Response(exportProtocol(data as Workspace,studyId,format),{headers:{...headers,"Content-Type":format==="json"?"application/json; charset=utf-8":"text/plain; charset=utf-8","Content-Disposition":`attachment; filename="blindstats-protocol-${studyId}.${format}"`}});
}
