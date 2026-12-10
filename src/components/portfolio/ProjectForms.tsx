"use client";

import {useState} from "react";
import {Form,Field} from "./ProfileForms";
import {publicationCategories,type Submission,type Member,type ProjectContent,type Attribution} from "@/lib/portfolio/projects";
import {saveProject,submitPublication,decidePublication,changeManager} from "@/app/studies/[studyId]/publications/actions";
import {saveAttribution} from "@/app/profile/actions";

const inputClass="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20";
function Study({id}:{id:string}){return <input type="hidden" name="study_id" value={id}/>;}
function Acknowledge(){return <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="ack" required className="mt-1"/><span>I have permission to share this exact representation. It contains no confidential Study information, participant information, unreleased assignments or blinding secrets.</span></label>;}
export function ProjectForm({study,project,archived}:{study:string;project?:ProjectContent&{slug:string;is_public:boolean};archived:boolean}){
  return <Form action={saveProject} submit="Save public project"><Study id={study}/>
    <Field name="slug" label="Project address (permanent once saved)" value={project?.slug} max={60} readOnly={!!project} required/>
    {archived&&project?<><input type="hidden" name="title" value={project.title}/><input type="hidden" name="description" value={project.description}/><input type="hidden" name="external_url" value={project.external_url||""}/><p className="text-sm">Archived Studies can hide their public project but cannot publish or edit its representation.</p></>:<>
      <Field name="title" label="Public project title" value={project?.title} max={200} required/>
      <Field name="description" label="Public description" value={project?.description} max={2000} multiline/>
      <Field name="external_url" label="Project website (optional HTTPS URL)" value={project?.external_url||""} max={500} type="url"/>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={project?.is_public||false}/>Make this project public</label>
    </>}
    <Acknowledge/>
  </Form>;
}
export function SubmissionForm({study,previous}:{study:string;previous?:Submission}){
  return <Form action={submitPublication} submit={previous?"Submit new version":"Submit for review"}><Study id={study}/><input type="hidden" name="replaces_id" value={previous?.id||""}/>
    <Field name="title" label="Publication title" value={previous?.title} max={200} required/>
    <label className="block text-sm font-medium">Category<select name="category" defaultValue={previous?.category||"other"} className={inputClass}>{Object.entries(publicationCategories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <Field name="description" label="Public description" value={previous?.description} max={2000} multiline/>
    <Field name="external_url" label="Already-public external material (optional HTTPS URL)" value={previous?.external_url||""} max={500} type="url"/>
    <Field name="proposed_attribution" label="Suggested contributors and roles (private to the review process)" value={previous?.proposed_attribution} max={1000} multiline/>
    <Acknowledge/>
  </Form>;
}
export function ApproveForm({study,item,members}:{study:string;item:Submission;members:Member[]}){
  return <Form action={decidePublication} submit="Approve publication" confirm="Approve this exact version and contributor tags? It will become public when the project is public and its release time is reached."><Study id={study}/><input type="hidden" name="id" value={item.id}/><input type="hidden" name="decision" value="approve"/>
    <label className="block text-sm font-medium">Release date and time (UTC; leave empty for immediate release)<input name="release_at" type="datetime-local" className={inputClass}/></label>
    <fieldset className="space-y-2"><legend className="text-sm font-semibold">Contributor tags (optional)</legend><p className="text-sm text-black/60 dark:text-white/60">Enter the contribution role beside each person you wish to tag. Leave others blank. Each person chooses whether to accept attribution.</p>{members.map(m=><Field key={m.id} name={`role_${m.id}`} label={m.name} max={100}/>)}</fieldset>
    <Acknowledge/>
  </Form>;
}
export function DecisionForm({study,id,decision}:{study:string;id:string;decision:"reject"|"withdraw"|"revoke"}){
  const label={reject:"Reject submission",withdraw:"Withdraw submission",revoke:"Revoke publication"}[decision];
  return <Form action={decidePublication} submit={label} confirm={`${label}? This version cannot be approved again.`}><Study id={study}/><input type="hidden" name="id" value={id}/><input type="hidden" name="decision" value={decision}/></Form>;
}
export function ManagerForm({study,member}:{study:string;member:Member}){
  return <Form action={changeManager} submit={member.manager?"Remove disclosure authority":"Grant disclosure authority"} confirm={`${member.manager?"Remove":"Grant"} disclosure authority for ${member.name}?`}><Study id={study}/><input type="hidden" name="user_id" value={member.id}/><input type="hidden" name="grant" value={String(!member.manager)}/></Form>;
}
export function AttributionForm({item}:{item:Attribution}){
  const [consent,setConsent]=useState(item.consent);
  const [include,setInclude]=useState(item.include_on_profile);
  const inactive=item.status!=="approved";
  if(inactive)return <Form action={saveAttribution} submit="Withdraw historical attribution" confirm="Withdraw consent for this retired version?"><input type="hidden" name="id" value={item.id}/></Form>;
  return <Form action={saveAttribution} submit="Save attribution"><input type="hidden" name="id" value={item.id}/>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)setInclude(false);}}/><span>Accept public attribution on the project</span></label>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="include" checked={include} disabled={!consent} onChange={e=>setInclude(e.target.checked)}/><span>Also include this publication on my profile</span></label>
  </Form>;
}
