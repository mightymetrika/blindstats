import { canSuggestNames, collectionNames, type CollectionNames } from "@/lib/protocol/collection-names";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { ProtocolWorkspace } from "@/components/protocol/ProtocolWorkspace";
import type { Workspace } from "@/lib/protocol/model";
import { createClient } from "@/lib/supabase/server";

export const dynamic="force-dynamic";
export default async function ProtocolPage({params}:{params:Promise<{studyId:string}>}) {
  const {studyId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studyId)) notFound();
  const client=await createClient();
  const {data:claims,error:authError}=await client.auth.getClaims();
  if(authError || !claims?.claims?.sub) redirect("/login");
  const {data,error}=await client.rpc("protocol_get_v1",{p_study_id:studyId});
  if(error?.code==="42501") notFound();
  if(error || !data) throw new Error("Unable to load research protocol.");
  const workspace=data as Workspace;
  let suggestions: CollectionNames | undefined;
  if (canSuggestNames(workspace)) {
    try {
      const names = await client.rpc("protocol_collection_names_v1",{p_study_id:studyId});
      if (!names.error) suggestions=collectionNames(names.data);
    } catch {
      // Optional assistance must never block ordinary authoring.
    }
  }
  // Authoring labels are not historical observations or report content.
  if(workspace.edit&&!workspace.archived){
    const roster=await client.rpc("protocol_authoring_members_v1",{p_study_id:studyId});
    if(!roster.error&&Array.isArray(roster.data)) workspace.authoring_members=roster.data;
  }
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-10">
    <div className="flex flex-wrap items-center justify-between gap-4"><Link className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60" href={`/studies/${studyId}`}>Back to Study</Link><SignOutButton/></div>
    <header className="mt-6"><p className="text-sm text-black/60 dark:text-white/60">{workspace.study_name}</p><h1 className="mt-1 text-3xl font-semibold">Research protocol</h1></header>
    <ProtocolWorkspace key={`${studyId}:${claims.claims.sub}`} studyId={studyId} initial={workspace} suggestions={suggestions}/>
  </main>;
}
