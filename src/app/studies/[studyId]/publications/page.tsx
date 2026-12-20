import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import type {Metadata} from "next";
import {createClient} from "@/lib/supabase/server";
import {ProjectForm,SubmissionForm,ApproveForm,DecisionForm,ManagerForm} from "@/components/portfolio/ProjectForms";
import {ExternalWorkLink} from "@/components/portfolio/ProjectView";
import {publicationCategories,type Workspace} from "@/lib/portfolio/projects";
import {SignOutButton} from "@/components/SignOutButton";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Project publications | blindstats",robots:{index:false,follow:false}};
const panel="mt-6 rounded-2xl border border-black/10 p-6 dark:border-white/15";
export default async function StudyPublicationsPage({params}:{params:Promise<{studyId:string}>}){
  const {studyId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studyId))notFound();
  const client=await createClient();
  const {data:claims,error:authError}=await client.auth.getClaims();
  if(authError||!claims?.claims?.sub)redirect("/login");
  const {data,error}=await client.rpc("get_study_publication_workspace_v2",{p_study_id:studyId});
  if(error?.code==="42501")notFound();
  if(error||!data)throw new Error("Unable to load project publications.");
  const study=await client.from("studies").select("name").eq("id",studyId).maybeSingle();
  if(study.error||!study.data)throw new Error("Unable to identify the private Study.");
  const w=data as Workspace;
  const project=w.project&&"title" in w.project?w.project:undefined;
  const archived=w.lifecycle==="archived";
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><Link href={`/studies/${studyId}`} className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60">Back to Study</Link><h1 className="mt-4 text-3xl font-semibold">Project publications</h1><p className="mt-2 font-medium [overflow-wrap:anywhere]">Private Study · {study.data.name}</p><p className="mt-2 text-sm text-black/60 dark:text-white/60">Curate a public research project without exposing the private Study.</p></div><SignOutButton/></header>
    <section className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Public project</h2><span className="rounded-full border border-black/15 px-3 py-1 text-xs dark:border-white/20">{w.project?.is_public?"Public":w.project?"Private":"Not configured"}</span></div>
      {w.project?.is_public&&w.project.slug&&<p className="mt-2 break-all text-sm">Public destination · /projects/{w.project.slug}</p>}
      {!w.can_manage&&w.project?.is_public&&w.project.slug&&<p className="mt-3 text-sm"><Link href={`/projects/${w.project.slug}`} prefetch={false} className="underline underline-offset-4">View public project</Link></p>}
      {w.can_manage&&(!archived||project)?<div className="mt-5"><ProjectForm study={studyId} project={project} archived={archived}/></div>:<p className="mt-3 text-sm text-black/60 dark:text-white/60">{archived?"This Study is archived.":w.project?"Your disclosure manager controls publication.":"A disclosure manager must configure the project before you can submit work."}</p>}
    </section>
    {w.can_delegate&&<details className={panel}><summary className="cursor-pointer font-semibold">Disclosure authority</summary><p className="mt-2 text-sm text-black/60 dark:text-white/60">Grant or remove publication management without changing other Study roles.</p><div className="mt-3 space-y-3">{w.members.map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-3 dark:border-white/15"><div className="min-w-0 break-words text-sm">{m.name} · {m.manager?"Disclosure manager":"Study member"}</div><ManagerForm study={studyId} member={m}/></div>)}</div></details>}
    {w.project&&!archived&&<details className={panel}><summary className="cursor-pointer text-lg font-semibold">Submit research work</summary><p className="mt-2 text-sm text-black/60 dark:text-white/60">Submit a description and optional link to material already available publicly. Native file and artifact publication is not supported.</p><div className="mt-4"><SubmissionForm study={studyId} members={w.members}/></div></details>}
    <section className={panel}><h2 className="text-xl font-semibold">{w.can_manage?"Publication review and history":"My submissions"}</h2><p className="mt-2 text-sm text-black/60 dark:text-white/60">Approved versions cannot be edited. A replacement requires new approval and fresh contributor consent.</p>{w.publications.length===0&&<p className="mt-4 text-sm">No submissions yet.</p>}
      {w.publications.map(p=><details key={`${p.id}:${p.status}`} className="mt-4 rounded-xl border border-black/10 p-4 dark:border-white/15"><summary className="cursor-pointer break-words font-medium">{p.title} <span className="text-xs font-normal text-black/60 dark:text-white/60">· {p.status} · v{p.version}</span></summary><div className="mt-4 space-y-4 break-words"><p className="text-sm">{publicationCategories[p.category]}{p.submitter?` · Submitted by ${p.submitter}`:""}</p>{p.description&&<p className="whitespace-pre-wrap text-sm">{p.description}</p>}<ExternalWorkLink value={p.external_url}/>{p.suggested_tags&&p.suggested_tags.length>0&&<div className="rounded-lg border border-black/10 p-3 dark:border-white/15"><h3 className="text-sm font-medium">Suggested contributors</h3><ul className="mt-1 text-sm">{p.suggested_tags.map(t=><li key={t.user_id}>{w.members.find(m=>m.id===t.user_id)?.name||"Former Study member"} · {t.role}</li>)}</ul></div>}{p.proposed_attribution&&<div className="rounded-lg border border-black/10 p-3 dark:border-white/15"><h3 className="text-sm font-medium">Suggested contributors (private)</h3><p className="mt-1 whitespace-pre-wrap text-sm">{p.proposed_attribution}</p></div>}{p.release_at&&<p className="text-sm">Release time: {new Date(p.release_at).toISOString().replace("T"," ").slice(0,16)} UTC</p>}
      {p.tags.length>0&&<ul className="space-y-1 text-sm">{p.tags.map(t=><li key={t.user_id}>{w.members.find(m=>m.id===t.user_id)?.name||"Former Study member"} · {t.role} · {t.consent?"Accepted":"Not accepted"}{t.include_on_profile?" · Selected for profile":""}</li>)}</ul>}
      {w.can_manage&&p.status==="pending"&&<div className="space-y-4 border-t border-black/10 pt-4 dark:border-white/15">{!archived&&<ApproveForm study={studyId} item={p} members={w.members}/>}<DecisionForm study={studyId} id={p.id} decision="reject"/></div>}
      {p.own&&p.status==="pending"&&<DecisionForm study={studyId} id={p.id} decision="withdraw"/>}
      {w.can_manage&&p.status==="approved"&&<DecisionForm study={studyId} id={p.id} decision="revoke"/>}
      {w.can_manage&&!archived&&(p.status==="approved"||p.status==="revoked")&&<details className="border-t border-black/10 pt-4 dark:border-white/15"><summary className="cursor-pointer text-sm font-medium">Submit a replacement version</summary><p className="mt-2 text-xs">Approving a replacement retires the previous version immediately, even if the new release is scheduled for later.</p><div className="mt-3"><SubmissionForm study={studyId} previous={p} members={w.members}/></div></details>}
      </div></details>)}
    </section>
  </main>;
}
