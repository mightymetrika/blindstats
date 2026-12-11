"use client";

import {useState} from "react";
import Link from "next/link";
import {Form,Field,CopyPublicLink} from "./ProfileForms";
import {publicationCategories,type Submission,type Member,type ProjectContent,type Attribution,type ContributorTag} from "@/lib/portfolio/projects";
import {saveProject,submitPublication,decidePublication,changeManager} from "@/app/studies/[studyId]/publications/actions";
import {saveAttribution} from "@/app/profile/actions";

const secondaryButton="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20";
const inputClass="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20";
function Study({id}:{id:string}){return <input type="hidden" name="study_id" value={id}/>;}
function Acknowledge(){return <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="ack" required className="mt-1"/><span>I have permission to share this exact representation. It contains no confidential Study information, participant information, unreleased assignments or blinding secrets.</span></label>;}
export function ProjectForm({study,project,archived}:{study:string;project?:ProjectContent&{slug:string;is_public:boolean};archived:boolean}){
  const [editing,setEditing]=useState(!project);
  const [saved,setSaved]=useState(false);
  if(project&&!editing)return <div className="space-y-3"><div><h3 className="text-lg font-semibold break-words">{project.title}</h3>{project.description&&<p className="mt-1 text-sm whitespace-pre-wrap break-words">{project.description}</p>}</div>{saved&&<span role="status" className="text-sm font-medium text-green-700 dark:text-green-300">✓ Saved</span>}<div className="flex flex-wrap items-center gap-2">{project.is_public&&<><Link href={`/projects/${project.slug}`} prefetch={false} className={secondaryButton}>View public project</Link><CopyPublicLink path={`/projects/${project.slug}`} label="Copy project link"/></>}{(!archived||project.is_public)&&<button type="button" className={secondaryButton} onClick={()=>{setEditing(true);setSaved(false);}}>{archived?"Hide project":"Edit project"}</button>}</div></div>;
  return <div className="space-y-3"><Form action={saveProject} submit={archived?"Hide project":"Save public project"} onSaved={()=>{setSaved(true);setEditing(false);}}><Study id={study}/>
    {archived&&project?<><input type="hidden" name="title" value={project.title}/><input type="hidden" name="description" value={project.description}/><input type="hidden" name="external_url" value={project.external_url||""}/><p className="text-sm">Archived Studies can hide their public project but cannot publish or edit its representation.</p></>:<>
      <Field name="title" label="Public project title" value={project?.title} max={200} required/>
      <Field name="description" label="Public description" value={project?.description} max={2000} multiline/>
      <Field name="external_url" label="Project website (optional HTTPS URL)" value={project?.external_url||""} max={500} type="url"/>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={project?.is_public||false}/>Make this project public</label>
    </>}
    <Acknowledge/>
  </Form>{project&&<button type="button" className={secondaryButton} onClick={()=>setEditing(false)}>Cancel</button>}</div>;
}
function ContributorPicker({members,initial=[]}:{members:Member[];initial?:ContributorTag[]}){
  const [selected,setSelected]=useState<Record<string,string>>(()=>Object.fromEntries(initial.filter(t=>members.some(m=>m.id===t.user_id)).map(t=>[t.user_id,t.role])));
  return <fieldset className="space-y-2"><legend className="text-sm font-semibold">Contributors (optional)</legend>{members.length===0&&<p className="text-sm">No Study members available.</p>}<div className="max-h-72 overflow-y-auto space-y-2">{members.map(m=><div key={m.id} className="rounded-lg border border-black/10 p-3 dark:border-white/15"><label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={Object.hasOwn(selected,m.id)} onChange={e=>{const checked=e.target.checked;setSelected(old=>{const next={...old};if(checked)next[m.id]="";else delete next[m.id];return next;});}}/>{m.name}{members.filter(other=>other.name===m.name).length>1?` · ${m.id.slice(0,8)}`:""}</label>{Object.hasOwn(selected,m.id)&&<label className="mt-2 block text-sm">Contribution role<input name={`role_${m.id}`} required maxLength={100} value={selected[m.id]} onChange={e=>setSelected(old=>({...old,[m.id]:e.target.value}))} className={inputClass}/></label>}</div>)}</div></fieldset>;
}
export function SubmissionForm({study,previous,members}:{study:string;previous?:Submission;members:Member[]}){
  const [submitted,setSubmitted]=useState(false);
  if(submitted)return <div className="flex flex-wrap items-center gap-3"><span role="status" className="text-sm font-medium text-green-700 dark:text-green-300">✓ Submitted for review</span>{!previous&&<button type="button" className={secondaryButton} onClick={()=>setSubmitted(false)}>Submit another</button>}</div>;
  return <Form action={submitPublication} submit={previous?"Submit new version":"Submit for review"} onSaved={()=>setSubmitted(true)}><Study id={study}/><input type="hidden" name="replaces_id" value={previous?.id||""}/>
    <Field name="title" label="Publication title" value={previous?.title} max={200} required/>
    <label className="block text-sm font-medium">Category<select name="category" defaultValue={previous?.category||"other"} className={inputClass}>{Object.entries(publicationCategories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <Field name="description" label="Public description" value={previous?.description} max={2000} multiline/>
    <Field name="external_url" label="Already-public external material (optional HTTPS URL)" value={previous?.external_url||""} max={500} type="url"/>
    <ContributorPicker members={members} initial={previous?.tags.length?previous.tags:previous?.suggested_tags}/>
    <Acknowledge/>
  </Form>;
}
export function ApproveForm({study,item,members}:{study:string;item:Submission;members:Member[]}){
  return <Form action={decidePublication} submit="Approve publication" confirm="Approve this exact version and contributor tags? It will become public when the project is public and its release time is reached."><Study id={study}/><input type="hidden" name="id" value={item.id}/><input type="hidden" name="decision" value="approve"/>
    <label className="block text-sm font-medium">Release date and time (UTC; leave empty for immediate release)<input name="release_at" type="datetime-local" className={inputClass}/></label>
    <ContributorPicker members={members} initial={item.suggested_tags}/>
    <Acknowledge/>
  </Form>;
}
export function DecisionForm({study,id,decision}:{study:string;id:string;decision:"reject"|"withdraw"|"revoke"}){
  const label={reject:"Reject submission",withdraw:"Withdraw submission",revoke:"Revoke publication"}[decision];
  return <Form action={decidePublication} variant="secondary" submit={label} confirm={`${label}? This version cannot be approved again.`}><Study id={study}/><input type="hidden" name="id" value={id}/><input type="hidden" name="decision" value={decision}/></Form>;
}
export function ManagerForm({study,member}:{study:string;member:Member}){
  return <Form action={changeManager} submit={member.manager?"Remove disclosure authority":"Grant disclosure authority"} confirm={`${member.manager?"Remove":"Grant"} disclosure authority for ${member.name}?`}><Study id={study}/><input type="hidden" name="user_id" value={member.id}/><input type="hidden" name="grant" value={String(!member.manager)}/></Form>;
}
export function AttributionForm({item,profilePublic}:{item:Attribution;profilePublic:boolean}){
  const [editing,setEditing]=useState(false);
  const [consent,setConsent]=useState(item.consent);
  const [include,setInclude]=useState(item.include_on_profile);
  const [saved,setSaved]=useState(false);
  const inactive=item.status!=="approved";
  const hidden=inactive?"Version retired":!item.project_public?"Project private":!item.released?"Release scheduled":!profilePublic?"Profile private":null;
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2 items-center"><span className="rounded-full border border-black/15 px-3 py-1 text-xs font-medium dark:border-white/20">{item.consent?"✓ Attribution accepted":"Attribution not accepted"}</span>{item.include_on_profile&&<span className="rounded-full border border-black/15 px-3 py-1 text-xs font-medium dark:border-white/20">✓ Selected for profile</span>}{(item.consent||inactive)&&<span className="text-sm text-black/60 dark:text-white/60">{hidden?`Hidden · ${hidden}`:"Visible on project"}</span>}{saved&&<span role="status" className="text-sm text-green-700 dark:text-green-300">✓ Saved</span>}</div>
    {!editing&&!inactive&&<button type="button" className={secondaryButton} onClick={()=>{setConsent(item.consent);setInclude(item.include_on_profile);setEditing(true);setSaved(false);}}>{item.consent?"Edit sharing":"Review attribution"}</button>}
    {editing&&!inactive&&<><Form action={saveAttribution} submit="Save sharing" onSaved={()=>{setSaved(true);setEditing(false);}}><input type="hidden" name="id" value={item.id}/>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)setInclude(false);}}/><span>Accept public attribution on the project</span></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="include" checked={include} disabled={!consent} onChange={e=>setInclude(e.target.checked)}/><span>Also include on my profile</span></label>
    </Form><button type="button" className={secondaryButton} onClick={()=>setEditing(false)}>Cancel</button></>}
    {!editing&&item.consent&&<Form action={saveAttribution} variant="secondary" submit="Withdraw attribution" confirm="Withdraw your attribution and remove this contribution from your public profile?" onSaved={()=>setSaved(true)}><input type="hidden" name="id" value={item.id}/></Form>}
  </div>;
}
