"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mutateProtocol } from "@/app/studies/[studyId]/protocol/actions";
import { SECTIONS, STATUS_LABEL, emptyProtocol, addressedCount, timingNote, type Protocol, type Workspace, type Member } from "@/lib/protocol/model";

import { StructuredEditor, StructuredRead } from "./StructuredEditor";
import { canonical, upgradeProtocol, normalizeSection, structuredError } from "@/lib/protocol/structured";
import { authoringMembers, pendingTags, sectionCandidate, sectionDirty, sectionError, type TagDrafts } from "@/lib/protocol/authoring";
import type { Result } from "@/app/studies/[studyId]/protocol/actions";

const panel="rounded-2xl border border-black/10 p-5 dark:border-white/15";
const secondary="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20 disabled:opacity-40";
const primary="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40";
const field="w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20 disabled:opacity-60";
const muted="text-sm text-black/60 dark:text-white/60";
const utc=(v:string)=>`${v.replace("T"," ").replace(/(?:\+00:00|Z)$/," UTC")}`;
const equal=(a:Protocol,b:Protocol)=>canonical(a)===canonical(b);

function ReadContent({content}:{content:Protocol}){
  return <div className="mt-3 divide-y divide-black/10 dark:divide-white/15">{SECTIONS.map(s=><details key={s.key} className="py-3"><summary className="cursor-pointer text-sm font-medium">{s.label} <span className="ml-2 font-normal text-black/55 dark:text-white/55">{STATUS_LABEL[content[s.key].status]}</span></summary><StructuredRead section={content[s.key]} content={content}/>{s.fields.map(f=>content[s.key].fields[f.key]&&<div key={f.key} className="mt-3"><p className="text-sm font-medium">{f.label}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{content[s.key].fields[f.key]}</p></div>)}</details>)}</div>;
}
function AccessRow({member,disabled,onSave}:{member:Member;disabled:boolean;onSave:(access:"none"|"reader"|"editor")=>void}){
  const [access,setAccess]=useState<"none"|"reader"|"editor">(member.access==="editor"||member.access==="reader"?member.access:"none");
  return <div className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="break-all text-sm">{member.name}</span>{member.access==="administrator"||member.access==="restricted"?<span className={muted}>{member.access==="administrator"?"Administrator":"Restricted analyst access"}</span>:<div className="flex items-center gap-2"><select aria-label={`Protocol access for ${member.name}`} value={access} disabled={disabled} className={field} onChange={e=>setAccess(e.target.value as typeof access)}><option value="none">No access</option><option value="reader">Reader</option><option value="editor">Editor</option></select><button className={secondary} disabled={disabled||access===member.access} onClick={()=>onSave(access)}>Save access</button></div>}</div>;
}
export function ProtocolWorkspace({studyId,initial}:{studyId:string;initial:Workspace}){
  const router=useRouter();
  const [editing,setEditing]=useState(false);
  const [content,setContent]=useState(()=>upgradeProtocol(initial.draft?.content??emptyProtocol()));
  const [editRevision,setEditRevision]=useState(initial.draft?.revision??0);
  const [editBase,setEditBase]=useState(()=>upgradeProtocol(initial.draft?.content??emptyProtocol()));
  const [tags,setTags]=useState<TagDrafts>({});
  const [reason,setReason]=useState("");
  const [message,setMessage]=useState<{error:boolean;text:string;scope:string}|null>(null);
  const [pending,startTransition]=useTransition();
  const [versionLimit,setVersionLimit]=useState(10);
  const [timelineLimit,setTimelineLimit]=useState(20);
  const [kind,setKind]=useState<"milestone"|"deviation">("milestone");
  const [eventTitle,setEventTitle]=useState("");
  const [eventDetail,setEventDetail]=useState("");
  const [occurredOn,setOccurredOn]=useState("");
  const [eventVersion,setEventVersion]=useState("");
  const saved=initial.draft?.content??emptyProtocol();
  const current=initial.versions[0];
  const timeline=[
    ...initial.versions.map(v=>({type:"commit" as const,at:v.committed_at,key:`version:${v.version}`,version:v})),
    ...initial.observations.map(o=>({type:"observation" as const,at:o.occurred_at,key:`${o.kind}:${o.reference}`,observation:o})),
    ...initial.events.map(e=>({type:"reported" as const,at:e.recorded_at,key:`event:${e.id}`,event:e})),
  ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.key.localeCompare(b.key));
  const actorLabel=(id:string)=>initial.observations.find(o=>o.kind==="team_member"&&o.reference===id)?.label.replace(/ — current membership added$/,"")??`Study account ${id.slice(0,8)}`;
  const writable=initial.edit&&!initial.archived;
  const members=authoringMembers(initial);
  const dirty=editing&&(!equal(content,editBase)||pendingTags(tags,content));
  const stale=editing&&(initial.draft?.revision??0)>editRevision;
  const validation=editing?(structuredError(content,SECTIONS)??(pendingTags(tags,content)?"Add or clear pending tag values before saving.":null)):null;
  const committed=Boolean(current&&equal(saved,current.content));
  const clearSuccess=()=>setMessage(previous=>previous?.error?previous:null);
  // Keep feedback in normal document flow near the action that produced it.
  const feedback=(scope:string)=>message?.scope===scope?<div className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3 text-sm ${message.error?"border-red-500 text-red-700 dark:text-red-300":"border-black/15 dark:border-white/20"}`}><span role={message.error?"alert":"status"} className="min-w-0 flex-1 break-words">{message.text}</span><button type="button" className={secondary} onClick={()=>setMessage(null)}>Dismiss feedback</button></div>:null;
  const run=(operation:Parameters<typeof mutateProtocol>[1],success:string,onSuccess?:(result:Extract<Result,{ok:true}>)=>void,scope="draft")=>{
    setMessage(null);
    startTransition(async()=>{
      try{
        const result=await mutateProtocol(studyId,operation);
        if(!result.ok){setMessage({error:true,text:result.message,scope});return;}
        onSuccess?.(result); setMessage({error:false,text:success,scope}); router.refresh();
      }catch{setMessage({error:true,text:"Unable to complete the action. Refresh and try again.",scope});}
    });
  };
  const beginEdit=()=>{const next=upgradeProtocol(saved);setContent(next);setEditBase(next);setEditRevision(initial.draft?.revision??0);setTags({});setEditing(true);setMessage(null);};
  const saveDraft=(key?:string)=>{
    if(pending||stale)return;
    const candidate=key?sectionCandidate(editBase,content,key):content;
    const error=structuredError(candidate,SECTIONS);
    if(error||pendingTags(tags,content,key))return;
    run({kind:"save",revision:editRevision,content:candidate},key?`${SECTIONS.find(s=>s.key===key)?.label??key} saved.`:"Draft saved.",result=>{
      if(result.revision===undefined)throw new Error("Save revision unavailable.");
      setEditBase(candidate);setEditRevision(result.revision);
      if(!key){setEditing(false);setTags({});}
    },key?`section:${key}`:"draft");
  };
  const cancelSection=(key:string)=>{
    if(pending)return;
    if((sectionDirty(editBase,content,key)||pendingTags(tags,content,key))&&!window.confirm("Discard unsaved changes in this section?"))return;
    const ids=new Set(content[key].records.map(r=>r.id));
    setTags(t=>Object.fromEntries(Object.entries(t).filter(([k])=>!ids.has(k.split(":")[0]))));
    setContent(p=>({...p,[key]:editBase[key]}));setMessage(null);
  };
  const changeApplicability=(key:string,na:boolean)=>{
    setContent(previous=>({...previous,[key]:normalizeSection({...previous[key],status:na?"not_applicable":"unspecified"})}));
  };
  return <div className="mt-6 grid gap-5" onChangeCapture={clearSuccess}>
    {initial.archived&&<p className={muted}>Archived Study · Read only</p>}
    {initial.protection==="recipient_e2ee_v1"&&<p className={muted}>Protocol metadata is managed storage, not recipient-only encrypted.</p>}
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">Working draft</h2><p className={muted}>{(editing?editRevision>0:Boolean(initial.draft))?`${addressedCount(editing?editBase:saved)} of ${SECTIONS.length} sections addressed · Based on ${current?`version ${current.version}`:"no committed version"}`:"Not started"}</p></div><span className="rounded-full border border-black/10 px-3 py-1 text-xs dark:border-white/15">{current?`Version ${current.version} committed`:"No committed version"}</span></div>
      {editing&&writable?<div className="mt-4">
        <p className={muted}>Document what is known. Do not enter participant data, allocation secrets or blinding mappings.</p>
        <p className={`${muted} mt-2`}>Use structured entries, your own narrative, or both. Save sections individually, or save the draft together when sections depend on one another.</p>
        {stale&&<p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">The saved draft changed elsewhere. Your unsaved work is still here. Copy it if needed, then reload before saving.</p>}
        {validation&&<p className="mt-3 text-sm text-red-700 dark:text-red-300">{validation}</p>}
        <div className="mt-3 divide-y divide-black/10 dark:divide-white/15">{SECTIONS.map(s=>{
          const section=content[s.key];
          const changed=sectionDirty(editBase,content,s.key)||pendingTags(tags,content,s.key);
          const localError=changed?(pendingTags(tags,content,s.key)?"Add or clear pending tag values before saving this section.":sectionError(editBase,content,s.key)):null;
          const narrative=<div className="space-y-2">{s.fields.map(f=><label key={f.key} className="mt-3 grid gap-1 text-sm">{f.label}<textarea className={field} rows={3} maxLength={4000} disabled={pending} value={section.fields[f.key]} placeholder={s.key==="background"?undefined:"Additional explanation, or narrative-only specification"} onChange={e=>{const value=e.target.value;setContent(p=>({...p,[s.key]:normalizeSection({...p[s.key],fields:{...p[s.key].fields,[f.key]:value}})}));}}/></label>)}</div>;
          return <details key={s.key} className="py-3"><summary className="cursor-pointer text-sm font-medium">{s.label} <span className="ml-2 font-normal text-black/55 dark:text-white/55">{changed?"Saved: ":""}{STATUS_LABEL[editBase[s.key].status]}{changed?" · Unsaved changes":""}{localError?" · Needs attention":""}</span></summary>
            <label className="mt-3 flex gap-2 text-sm"><input type="checkbox" checked={section.status==="not_applicable"} disabled={pending||(section.status!=="not_applicable"&&(Object.values(section.fields).some(v=>v!=="")||section.notes!==""||section.records.length>0||section.extras.length>0))} onChange={e=>changeApplicability(s.key,e.target.checked)}/>Not applicable</label>
            {section.status!=="not_applicable"&&<>
              {s.key==="background"&&narrative}
              <StructuredEditor section={section} sectionKey={s.key} content={content} disabled={pending} members={members} tags={tags} onTagChange={(key,value)=>{clearSuccess();setTags(t=>({...t,[key]:value}));}} onChange={next=>{clearSuccess();const removed=new Set(section.records.filter(r=>!next.records.some(n=>n.id===r.id)).map(r=>r.id));if(removed.size)setTags(t=>Object.fromEntries(Object.entries(t).filter(([k])=>!removed.has(k.split(":")[0]))));setContent(p=>({...p,[s.key]:next}));}}/>
              {s.key!=="background"&&<details className="mt-3" open={Object.values(editBase[s.key].fields).some(v=>v!=="")}><summary className="cursor-pointer text-sm font-medium">Narrative and rationale (optional)</summary><p className={`${muted} mt-2`}>Write your own explanation or document this section entirely in prose. No need to repeat structured entries.</p>{narrative}</details>}
              {(section.records.length>0||section.extras.length>0||section.notes!=="")&&<details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Preview structured summary</summary><div className="mt-2"><StructuredRead section={section} content={content}/></div></details>}
            </>}
            <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={primary} disabled={pending||stale||!changed||!!localError} onClick={()=>saveDraft(s.key)} aria-label={`Save section: ${s.label}`}>Save section</button><button type="button" className={secondary} disabled={pending||!changed} onClick={()=>cancelSection(s.key)} aria-label={`Cancel section changes: ${s.label}`}>Cancel changes</button></div>
            {localError&&<p className="mt-2 text-sm text-red-700 dark:text-red-300">{localError}</p>}
            {feedback(`section:${s.key}`)}
          </details>;
        })}</div>
        <div className="mt-4 flex flex-wrap gap-2"><button className={primary} disabled={pending||stale||!!validation||(!dirty&&editRevision>0)} onClick={()=>saveDraft()}>Save draft</button><button className={secondary} disabled={pending} onClick={()=>{if(!dirty||window.confirm("Discard unsaved draft changes?")){setEditing(false);setTags({});setMessage(null);router.refresh();}}}>{dirty?"Cancel":"Done editing"}</button></div>
        {feedback("draft")}
      </div>:<>{initial.draft&&<ReadContent content={saved}/>} {writable&&<button className={`${secondary} mt-4`} disabled={pending} onClick={beginEdit}>{initial.draft?"Edit draft":"Create draft"}</button>}</>}
      {initial.admin&&writable&&initial.draft&&!editing&&!committed&&addressedCount(saved)>0&&<div className="mt-5 border-t border-black/10 pt-4 dark:border-white/15">
        {current&&<label className="grid gap-1 text-sm">Amendment reason<textarea className={field} value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000} rows={2} disabled={pending}/></label>}
        <p className={`${muted} mt-2`}>Commitments are immutable and use the current server time, not the intended start date.</p>
        <button className={`${primary} mt-3`} disabled={pending||(Boolean(current)&&!reason.trim())} onClick={()=>{if(window.confirm(`Commit version ${(current?.version??0)+1}? This snapshot cannot be edited.`))run({kind:"commit",revision:initial.draft!.revision,reason},"Protocol version committed.",()=>setReason(""));}}>Commit version</button>
      </div>}
      {!editing&&feedback("draft")}
    </section>
    <details className={panel}><summary className="cursor-pointer text-lg font-semibold">Version history <span className="text-sm font-normal text-black/60 dark:text-white/60">({initial.versions.length})</span></summary>
      {!initial.versions.length&&<p className={`${muted} mt-3`}>No committed versions.</p>}
      {initial.versions.slice(0,versionLimit).map(v=><details key={v.version} className="mt-3 rounded-lg border border-black/10 p-3 dark:border-white/15"><summary className="cursor-pointer font-medium">Version {v.version} <span className="text-xs font-normal text-black/60 dark:text-white/60">{utc(v.committed_at)}</span></summary><p className={`${muted} mt-2`}>Committed by {actorLabel(v.committed_by)}</p>{v.reason&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">Amendment: {v.reason}</p>}{timingNote(v,initial.observations)&&<p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{timingNote(v,initial.observations)}</p>}<ReadContent content={v.content}/><a className={`${secondary} mt-3 inline-block`} href={`/studies/${studyId}/protocol/export?format=report&version=${v.version}`} download>Download version {v.version} report</a></details>)}
      {versionLimit<initial.versions.length&&<button className={`${secondary} mt-3`} onClick={()=>setVersionLimit(n=>n+10)}>Show more versions</button>}
    </details>
    <details className={panel}><summary className="cursor-pointer text-lg font-semibold">Research timeline and deviations <span className="text-sm font-normal text-black/60 dark:text-white/60">({initial.events.length} reported)</span></summary>
      <p className={`${muted} mt-3`}>Commitments and reported records are ordered by server recording time. Platform observations use the original module timestamp and are live, viewer-authorized references. Current team membership is not a complete membership history.</p>
      {timeline.slice(0,timelineLimit).map(entry=>entry.type==="commit"?<div key={entry.key} className="mt-3 border-t border-black/10 pt-3 dark:border-white/15"><p className="text-sm font-medium">Protocol version {entry.version.version} committed</p><p className={muted}>{utc(entry.at)} · Commitment</p></div>:entry.type==="observation"?<div key={entry.key} className="mt-3 border-t border-black/10 pt-3 dark:border-white/15"><p className="break-words text-sm font-medium">{entry.observation.label}</p><p className={muted}>{utc(entry.at)} · Platform observed · {entry.observation.source}</p></div>:<details key={entry.key} className="mt-3 rounded-lg border border-black/10 p-3 dark:border-white/15"><summary className="cursor-pointer break-words text-sm font-medium">{entry.event.kind==="deviation"?"Deviation":"Milestone"}: {entry.event.title}</summary><p className={`${muted} mt-2`}>Researcher reported · Occurrence: {entry.event.occurred_on??"Unknown"} · Recorded: {utc(entry.at)}{entry.event.version?` · Version ${entry.event.version}`:""}</p><p className={muted}>Recorded by {actorLabel(entry.event.recorded_by)}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{entry.event.detail}</p><p className={`${muted} mt-2 break-all`}>Record ID: {entry.event.id}</p></details>)}
      {!timeline.length&&<p className={`${muted} mt-2`}>No recorded events.</p>}
      {timelineLimit<timeline.length&&<button className={`${secondary} mt-3`} onClick={()=>setTimelineLimit(n=>n+20)}>Show more timeline entries</button>}
      {writable&&<details className="mt-5 border-t border-black/10 pt-4 dark:border-white/15"><summary className="cursor-pointer font-medium">Record milestone or deviation</summary><form className="mt-3 grid gap-3" onSubmit={e=>{e.preventDefault();run({kind:"record",eventKind:kind,title:eventTitle,detail:eventDetail,occurredOn:occurredOn||null,version:current&&eventVersion?Number(eventVersion):null},"Research record saved.",()=>{setEventTitle("");setEventDetail("");setOccurredOn("");setEventVersion("");},"event");}}>
        <label className="grid gap-1 text-sm">Record type<select className={field} value={kind} disabled={pending} onChange={e=>setKind(e.target.value as typeof kind)}><option value="milestone">Milestone</option><option value="deviation" disabled={!current}>Deviation</option></select></label>
        <label className="grid gap-1 text-sm">Title<input className={field} required maxLength={200} value={eventTitle} disabled={pending} onChange={e=>setEventTitle(e.target.value)}/></label>
        <label className="grid gap-1 text-sm">Description<textarea className={field} required maxLength={4000} rows={3} value={eventDetail} disabled={pending} onChange={e=>setEventDetail(e.target.value)}/></label>
        <label className="grid gap-1 text-sm">Reported occurrence date (optional)<input className={field} type="date" value={occurredOn} disabled={pending} onChange={e=>setOccurredOn(e.target.value)}/></label>
        {initial.versions.length>0?<label className="grid gap-1 text-sm">Related committed version{kind==="deviation"?" (required)":" (optional)"}<select className={field} required={kind==="deviation"} disabled={pending} value={eventVersion} onChange={e=>setEventVersion(e.target.value)}><option value="">Select version</option>{initial.versions.map(v=><option key={v.version} value={v.version}>Version {v.version}</option>)}</select></label>:<p className={muted}>Milestones can be recorded now. Deviations require a committed protocol version.</p>}
        <p className={muted}>Records are append-only. Document corrections as new records referring to the earlier record.</p><button className={`${primary} justify-self-start`} disabled={pending||!eventTitle.trim()||!eventDetail.trim()||(kind==="deviation"&&!eventVersion)}>Record event</button>
        {feedback("event")}
      </form></details>}
    </details>
    {initial.admin&&<details className={panel}><summary className="cursor-pointer text-lg font-semibold">Protocol access</summary><p className={`${muted} mt-3`}>Readers can view and download. Editors can also save drafts and record events. Only administrators can commit versions. Access does not grant other workflow permissions.</p><div className="mt-3 divide-y divide-black/10 dark:divide-white/15">{initial.members.map(m=><div key={m.id}><AccessRow key={`${m.id}:${m.access}`} member={m} disabled={pending||initial.archived} onSave={access=>run({kind:"access",userId:m.id,access},"Protocol access updated.",undefined,`access:${m.id}`)}/>{feedback(`access:${m.id}`)}</div>)}</div></details>}
    <section className={panel}><h2 className="text-lg font-semibold">Download protocol and history</h2><p className={`${muted} mt-1`}>Includes the saved draft, committed versions, reported events and observations you are authorized to see.</p><div className="mt-3 flex flex-wrap gap-2">{initial.draft&&<a className={secondary} href={`/studies/${studyId}/protocol/export?format=report&version=draft`} download>Saved draft report</a>}{current&&<a className={secondary} href={`/studies/${studyId}/protocol/export?format=report&version=${current.version}`} download>Latest committed report</a>}<a className={secondary} href={`/studies/${studyId}/protocol/export?format=md`} download>Markdown history</a><a className={secondary} href={`/studies/${studyId}/protocol/export?format=json`} download>JSON</a></div></section>
  </div>;
}
