import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {SignOutButton} from "@/components/SignOutButton";
import {TeamForm} from "@/components/portfolio/TeamForm";
import type {StudyTeam} from "@/lib/portfolio/projects";
export const dynamic="force-dynamic";
export default async function StudyTeamPage({params}:{params:Promise<{studyId:string}>}){
  const {studyId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studyId))notFound();
  const client=await createClient();
  const {data:claims,error:authError}=await client.auth.getClaims();
  if(authError||!claims?.claims?.sub)redirect("/login");
  const {data,error}=await client.rpc("get_study_team_v1",{p_study_id:studyId});
  if(error?.code==="42501")notFound();
  if(error||!data)throw new Error("Unable to load Study team.");
  const team=data as StudyTeam;
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><Link href={`/studies/${studyId}`} className="text-sm font-medium underline underline-offset-4 text-black/60 dark:text-white/60">Back to Study</Link><h1 className="mt-4 text-3xl font-semibold">Study team</h1></div><SignOutButton/></header>
    <section className="mt-8 rounded-2xl border border-black/10 p-6 dark:border-white/15"><h2 className="text-xl font-semibold">Members <span className="text-sm font-normal text-black/60 dark:text-white/60">({team.members.length})</span></h2><ul className="mt-4 divide-y divide-black/10 dark:divide-white/15">{team.members.map(m=><li key={m.id} className="py-3 flex flex-wrap justify-between items-center gap-2"><div className="min-w-0 break-words"><p className="font-medium">{m.name}</p>{m.email&&m.email!==m.name&&<p className="text-sm text-black/60 dark:text-white/60">{m.email}</p>}</div>{m.manager&&<span className="rounded-full border border-black/15 px-3 py-1 text-xs dark:border-white/20">Disclosure manager</span>}</li>)}</ul>{team.can_add&&<div className="mt-5 border-t border-black/10 pt-5 dark:border-white/15"><h3 className="mb-3 font-semibold">Add member</h3><TeamForm study={studyId}/><p className="mt-3 text-xs text-black/60 dark:text-white/60">Membership does not grant research workflow or disclosure-management permissions.</p></div>}</section>
  </main>;
}
