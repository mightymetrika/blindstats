import Link from "next/link";
import {safeLink} from "@/lib/portfolio/model";
import {publicationCategories,type PublicProject,type PublicContribution} from "@/lib/portfolio/projects";

export function ExternalWorkLink({value,label="View external material"}:{value:string|null;label?:string}){
  const url=safeLink(value);
  return url?<a href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-3 inline-block text-sm font-medium underline underline-offset-4">{label}</a>:null;
}
export function ProjectView({project}:{project:PublicProject}){
  return <div className="space-y-8 break-words">
    <section className="rounded-2xl border border-black/10 p-6 dark:border-white/15"><p className="text-sm text-black/60 dark:text-white/60">Research project</p><h1 className="mt-2 text-3xl font-semibold">{project.title}</h1>{project.description&&<p className="mt-3 whitespace-pre-wrap text-sm">{project.description}</p>}<ExternalWorkLink value={project.external_url} label="Project website"/></section>
    <section><h2 className="text-xl font-semibold">Research outputs</h2>{project.publications.length===0?<p className="mt-3 text-sm text-black/60 dark:text-white/60">No published research outputs.</p>:<div className="mt-4 grid gap-3">{project.publications.map(p=><article id={`output-${p.public_id}`} key={p.public_id} className="scroll-mt-6 rounded-2xl border border-black/10 p-5 dark:border-white/15"><p className="text-xs text-black/60 dark:text-white/60">{publicationCategories[p.category]} · Version {p.version}</p><h3 className="mt-1 font-semibold">{p.title}</h3>{p.description&&<p className="mt-2 whitespace-pre-wrap text-sm">{p.description}</p>}<ExternalWorkLink value={p.external_url}/>{p.contributors.length>0&&<div className="mt-4 border-t border-black/10 pt-3 dark:border-white/15"><h4 className="text-sm font-medium">Contributors</h4><ul className="mt-2 space-y-1 text-sm">{p.contributors.map(c=><li key={c.username}><Link href={`/profile/${c.username}`} prefetch={false} className="underline underline-offset-4">{c.public_name}</Link> · {c.role}</li>)}</ul></div>}</article>)}</div>}</section>
  </div>;
}
export function ContributionCards({items,preview=false}:{items:PublicContribution[];preview?:boolean}){
  return <section>{preview?<h3 className="text-xl font-semibold">Study-approved contributions</h3>:<h2 className="text-xl font-semibold">Study-approved contributions</h2>}<p className="mt-1 text-sm text-black/60 dark:text-white/60">Project-approved attribution, not independent verification of scientific claims.</p>{items.length===0?<p className="mt-4 text-sm text-black/60 dark:text-white/60">No shared Study contributions.</p>:<div className="mt-4 grid gap-3">{items.map(p=><article key={p.public_id} className="rounded-2xl border border-black/10 p-5 dark:border-white/15"><p className="text-xs text-black/60 dark:text-white/60">{publicationCategories[p.category]} · Version {p.version}</p><h3 className="mt-1 font-semibold">{p.title}</h3><p className="mt-1 text-sm">{p.role} · {p.project_title}</p>{p.description&&<p className="mt-2 whitespace-pre-wrap text-sm">{p.description}</p>}<Link href={`/projects/${p.project_slug}#output-${p.public_id}`} prefetch={false} className="mt-3 inline-block text-sm font-medium underline underline-offset-4">View project output</Link></article>)}</div>}</section>;
}
