"use client";
import { useEffect, useLayoutEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mutateProtocol } from "@/app/studies/[studyId]/protocol/actions";
import { SECTIONS, STATUS_LABEL, emptyProtocol, addressedCount, timingNote, type Protocol, type Workspace, type Member } from "@/lib/protocol/model";

import { canSuggestNames, type CollectionNames } from "@/lib/protocol/collection-names";
import { StructuredEditor, StructuredRead } from "./StructuredEditor";
import { type Entry, canonical, upgradeProtocol, normalizeSection, structuredError } from "@/lib/protocol/structured";
import { RECORDS } from "@/lib/protocol/structured-spec";
import { authoringLabel, authoringMembers, pendingTags, prepareSection, sectionDirty, type TagDrafts } from "@/lib/protocol/authoring";
import type { Result } from "@/app/studies/[studyId]/protocol/actions";

const panel="rounded-2xl border border-black/10 p-5 dark:border-white/15";
const secondary="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20 disabled:opacity-40";
const primary="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40";
const field="w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20 disabled:opacity-60";
const muted="text-sm text-black/60 dark:text-white/60";
function TimelineTime({value}:{value:string}){
  const [expanded,setExpanded]=useState(false);
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return <span>{value}</span>;
  return <span className="inline-flex flex-wrap items-baseline gap-x-2">
    <time dateTime={value}>{date.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"medium",timeZone:"UTC"})} UTC</time>
    <button type="button" className="underline" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>Exact time</button>
    <span className="break-all" hidden={!expanded}>{value}</span>
  </span>;
}
const utc=(v:string)=>`${v.replace("T"," ").replace(/(?:\+00:00|Z)$/," UTC")}`;
const equal=(a:Protocol,b:Protocol)=>canonical(a)===canonical(b);

function SectionReading({content,sectionKey}:{content:Protocol;sectionKey:string}){
  const section=content[sectionKey];
  const spec=SECTIONS.find(s=>s.key===sectionKey)!;
  return <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
    {spec.fields.map(f=>section.fields[f.key]&&<div key={f.key}>
      {f.label!==spec.label&&<p className="font-medium">{f.label}</p>}
      <p className="whitespace-pre-wrap leading-relaxed">{section.fields[f.key]}</p>
    </div>)}
    <StructuredRead section={section} content={content} grouped/>
    {section.status==="unspecified"&&<p className={muted}>No information documented.</p>}
  </div>;
}
function ReadContent({content}:{content:Protocol}){
  return <div className="mt-3 divide-y divide-black/10 dark:divide-white/15">{SECTIONS.map(s=><details key={s.key} className="py-3">
    <summary className="cursor-pointer text-sm font-medium">{s.label} <span className="ml-2 font-normal text-black/55 dark:text-white/55">{STATUS_LABEL[content[s.key].status]}</span></summary>
    <SectionReading content={content} sectionKey={s.key}/>
  </details>)}</div>;
}
function AccessRow({member,disabled,onSave}:{member:Member;disabled:boolean;onSave:(access:"none"|"reader"|"editor")=>void}){
  const [access,setAccess]=useState<"none"|"reader"|"editor">(member.access==="editor"||member.access==="reader"?member.access:"none");
  return <div className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="break-all text-sm">{member.name}</span>{member.access==="administrator"||member.access==="restricted"?<span className={muted}>{member.access==="administrator"?"Administrator":"Restricted analyst access"}</span>:<div className="flex items-center gap-2"><select aria-label={`Protocol access for ${member.name}`} value={access} disabled={disabled} className={field} onChange={e=>setAccess(e.target.value as typeof access)}><option value="none">No access</option><option value="reader">Reader</option><option value="editor">Editor</option></select><button className={secondary} disabled={disabled||access===member.access} onClick={()=>onSave(access)}>Save access</button></div>}</div>;
}
// The lower actions can sit at the viewport edge. Leave already visible results still.
function revealSectionResult(result:HTMLElement){
  const {top,bottom}=result.getBoundingClientRect();
  const viewport=window.visualViewport;
  const start=viewport?.offsetTop??0;
  const end=start+(viewport?.height??window.innerHeight);
  if(top<start)window.scrollBy(0,Math.floor(top-start));
  else if(bottom>end)window.scrollBy(0,Math.ceil(bottom-end));
}

export function ProtocolWorkspace({studyId,initial,suggestions}:{studyId:string;initial:Workspace;suggestions?:CollectionNames}){
  const router=useRouter();
  const [editing,setEditing]=useState(false);
  const [selected,setSelected]=useState<string>(SECTIONS[0].key);
  const reader=useRef<HTMLDialogElement>(null);
  const [reading,setReading]=useState("");
  const navigationId=useId();
  const [returnId,setReturnId]=useState("");
  const focusTarget=useRef("");
  const previousSelection=useRef(selected);
  const sectionId=(key:string)=>`${navigationId}-${key}`;
  useEffect(()=>{
    if(previousSelection.current===selected)return;
    previousSelection.current=selected;
    const section=document.getElementById(`${navigationId}-${selected}`);
    const target=focusTarget.current;
    focusTarget.current="";
    const heading=(target==="phases" ? section?.querySelector<HTMLElement>('[data-entry-group="phase"]')
      : target ? Array.from(section?.querySelectorAll<HTMLDetailsElement>("[data-entry-id]")??[]).find(el=>el.dataset.entryId===target) : null)
      ?? document.getElementById(`${navigationId}-${selected}-heading`);
    if(heading instanceof HTMLDetailsElement)heading.open=true;
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView?.({block:"start"});
  },[selected,navigationId]);
  const [content,setContent]=useState(()=>upgradeProtocol(initial.draft?.content??emptyProtocol()));
  const [editRevision,setEditRevision]=useState(initial.draft?.revision??0);
  const [editBase,setEditBase]=useState(()=>upgradeProtocol(initial.draft?.content??emptyProtocol()));
  // StructuredEditor replaces an entry on every edit, including typing then clearing.
  // Only the original objects created by Add literature reference are placeholders.
  const [placeholders,setPlaceholders]=useState<Set<Entry>>(()=>new Set());
  const [tags,setTags]=useState<TagDrafts>({});
  const [reason,setReason]=useState("");
  const [message,setMessage]=useState<{error:boolean;text:string;scope:string;saved?:boolean}|null>(null);
  const [pending,startTransition]=useTransition();
  const lowerSave=useRef<{button:HTMLButtonElement;watch:AbortController}|null>(null);
  useEffect(()=>()=>lowerSave.current?.watch.abort(),[]);
  useLayoutEffect(()=>{
    const request=lowerSave.current;
    if(!request||pending||!message)return;
    lowerSave.current=null;
    const {button,watch}=request;
    if(watch.signal.aborted)return;
    watch.abort();
    if(message.scope!==`section:${selected}:end`||!button.isConnected)return;
    if(document.activeElement!==document.body&&document.activeElement!==button)return;
    const result=document.getElementById(`${navigationId}-lower-result`);
    if(!result)return;
    // Disabling the pending button drops focus. Restore retry, or the status after success.
    (message.error&&!button.disabled?button:result).focus({preventScroll:true});
    revealSectionResult(result);
  },[message,pending,selected,navigationId]);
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
  const background=content.background;
  const references=placeholders.size?background.records.filter(row=>
    !placeholders.has(row)||row.kind!=="reference"||row.name!==""||row.notes!==""||
    Object.keys(row.values).length>0||row.extras.length>0||
    editBase.background.records.some(savedRow=>savedRow.id===row.id)
  ):background.records;
  // Keep the visible rows until success. Normal validation still rejects dangling links.
  const savable=references.length===background.records.length?content:{
    ...content,background:normalizeSection({...background,records:references})
  };
  const dirty=editing&&(!equal(savable,editBase)||pendingTags(tags,content));
  const stale=editing&&(initial.draft?.revision??0)>editRevision;
  const validation=editing?(structuredError(savable,SECTIONS)??(pendingTags(tags,content)?"Save the section first, or add or clear pending tags.":null)):null;
  const committed=Boolean(current&&equal(saved,current.content));
  // Use the confirmed persisted document, not the editor's automatic legacy upgrade,
  // for the prominent commitment status. A returned revision may precede refresh.
  const confirmedContent=editing&&editRevision>(initial.draft?.revision??0)?editBase:saved;
  const hasConfirmedDraft=Boolean(initial.draft)||(editing&&editRevision>0);
  const savedNotCommitted=hasConfirmedDraft&&!Boolean(current&&equal(confirmedContent,current.content));
  const sectionStates=SECTIONS.map(s=>{
    const changed=editing&&(sectionDirty(editBase,savable,s.key)||pendingTags(tags,content,s.key));
    const prepared=changed?prepareSection(editBase,savable,s.key,tags):undefined;
    const localError=prepared?.error;
    const rejected=message?.error&&(message.scope===`section:${s.key}`||message.scope===`section:${s.key}:end`);
    return {s,prepared,changed,localError,rejected,status:STATUS_LABEL[(editing?editBase:saved)[s.key].status]};
  });
  const clearSuccess=()=>setMessage(previous=>previous?.error?previous:null);
  const selectSection=(key:string)=>{if(!pending&&key!==selected){clearSuccess();setSelected(key);}};
  const viewCommitted=current&&<button type="button" className={secondary} disabled={pending} onClick={()=>{
    setReading(selected);
    reader.current?.showModal();
  }}>View committed v{current.version}</button>;
  const locateIssue=(only?:string,fieldId?:string)=>{
    for(const s of SECTIONS){
      if(only&&only!==s.key)continue;
      for(const entry of content[s.key].records){
        const field=Object.keys(RECORDS[entry.kind].fields).find(k=>only?fieldId===entry.id+":"+k:tags[entry.id+":"+k]?.trim());
        const {assessmentAnchor,offsetDays,phases}=entry.values;
        const incomplete=entry.kind==="occasion"&&(assessmentAnchor!==undefined||offsetDays!==undefined)&&
          (!assessmentAnchor||typeof offsetDays!=="number"||!Number.isInteger(offsetDays)||Math.abs(offsetDays)>36500||!Array.isArray(phases)||phases.length!==1);
        if(!field&&(fieldId||!incomplete))continue;
        const label=field?RECORDS[entry.kind].fields[field].label:"Schedule";
        return <button type="button" disabled={pending} className="mt-2 block text-left text-sm font-medium underline [overflow-wrap:anywhere]" onClick={()=>{
          selectSection(s.key);
          requestAnimationFrame(()=>{
            const region=document.getElementById(sectionId(s.key));
            const row=Array.from(region?.querySelectorAll<HTMLDetailsElement>("[data-entry-id]")??[]).find(el=>el.dataset.entryId===entry.id);
            if(!row)return;
            row.open=true;
            const input=field?Array.from(row.querySelectorAll<HTMLInputElement>("[data-pending-tag]")).find(el=>el.dataset.pendingTag===label)
              :row.querySelector<HTMLElement>('[aria-invalid="true"]');
            const parent=input?.closest("details");
            if(parent)parent.open=true;
            input?.focus({preventScroll:true});
            input?.scrollIntoView?.({block:"center"});
          });
        }}>{field?"Find pending tag":"Find incomplete schedule"} · {s.label} · {authoringLabel(content,entry)} · {label}</button>;
      }
    }
    return null;
  };
  // Keep feedback in normal document flow near the action that produced it.
  const savedCue=(scope:string)=>message?.saved&&message.scope===scope?
    <span role="status" {...(scope.endsWith(":end")?{id:`${navigationId}-lower-result`,tabIndex:-1}:{})} className="text-sm font-medium text-green-700 dark:text-green-300">
      <span aria-hidden="true">✓ Saved</span><span className="sr-only">{message.text}</span>
    </span>:null;
  const feedback=(scope:string)=>message?.scope===scope&&!message.saved?<div {...(scope.endsWith(":end")?{id:`${navigationId}-lower-result`,tabIndex:-1}:{})} className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3 text-sm ${message.error?"border-red-500 text-red-700 dark:text-red-300":"border-black/15 dark:border-white/20"}`}><span role={message.error?"alert":"status"} className="min-w-0 flex-1 break-words">{message.text}</span><button type="button" className={secondary} onClick={()=>{
    if(scope.endsWith(":end"))document.getElementById(`${navigationId}-lower-save`)?.focus({preventScroll:true});
    setMessage(null);
  }}>Dismiss feedback</button></div>:null;
  const run=(operation:Parameters<typeof mutateProtocol>[1],success:string,onSuccess?:(result:Extract<Result,{ok:true}>)=>void,scope="draft")=>{
    setMessage(null);
    startTransition(async()=>{
      try{
        const result=await mutateProtocol(studyId,operation);
        if(!result.ok){setMessage({error:true,text:result.message,scope});return;}
        onSuccess?.(result); setMessage({error:false,text:success,scope,saved:operation.kind==="save"}); router.refresh();
      }catch{setMessage({error:true,text:"Unable to complete the action. Refresh and try again.",scope});}
    });
  };
  const beginEdit=()=>{setPlaceholders(new Set());setReturnId("");document.getElementById(`${sectionId(selected)}-heading`)?.focus({preventScroll:true});const next=upgradeProtocol(saved);setContent(next);setEditBase(next);setEditRevision(initial.draft?.revision??0);setTags({});setEditing(true);setMessage(null);};
  const saveDraft=(key?:string,lowerButton?:HTMLButtonElement)=>{
    if(pending||stale)return;
    const prepared=key?sectionStates.find(state=>state.s.key===key)?.prepared:undefined;
    if(key&&(!prepared?.candidate||prepared.error))return;
    const candidate=prepared?.candidate??savable;
    const error=structuredError(candidate,SECTIONS);
    if(error||(!key&&pendingTags(tags,content)))return;
    if(lowerButton){
      // A later interaction takes precedence over this save, even if focus returns to body.
      const watch=new AbortController();
      lowerSave.current={button:lowerButton,watch};
      for(const type of ["focusin","pointerdown","keydown","wheel","touchmove","blur"]){
        window.addEventListener(type,()=>watch.abort(),{signal:watch.signal,passive:true});
      }
    }
    run({kind:"save",revision:editRevision,content:candidate},key?`${SECTIONS.find(s=>s.key===key)?.label??key} saved.`:"Draft saved.",result=>{
      if(result.revision===undefined)throw new Error("Save revision unavailable.");
      setEditBase(candidate);setEditRevision(result.revision);
      if(!key||key==="background")setPlaceholders(new Set());
      if(!key){setEditing(false);setTags({});}
      else if(candidate[key]!==content[key])setContent(previous=>({...previous,[key]:candidate[key]}));
      if(prepared?.consumed?.length){
        const consumed=new Set(prepared.consumed);
        setTags(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>!consumed.has(id))));
      }
    },key?`section:${key}${lowerButton?":end":""}`:"draft");
  };
  const cancelSection=(key:string)=>{
    if(pending)return;
    if((sectionDirty(editBase,savable,key)||pendingTags(tags,content,key))&&!window.confirm("Discard unsaved changes in this section?"))return;
    const ids=new Set(content[key].records.map(r=>r.id));
    setTags(t=>Object.fromEntries(Object.entries(t).filter(([k])=>!ids.has(k.split(":")[0]))));
    if(key==="background")setPlaceholders(new Set());
    setContent(p=>({...p,[key]:editBase[key]}));setMessage(null);
  };
  const changeApplicability=(key:string,na:boolean)=>{
    setContent(previous=>({...previous,[key]:normalizeSection({...previous[key],status:na?"not_applicable":"unspecified"})}));
  };
  return <div className="mt-6 grid gap-5" onChangeCapture={clearSuccess}>
    {current&&<dialog ref={reader} aria-label={`Committed protocol v${current.version}`} className="m-auto w-[94vw] max-w-3xl rounded-2xl bg-background text-foreground backdrop:bg-black/40" onClose={()=>setReading("")}>
      {reading&&<div className="flex max-h-[90dvh] flex-col">
        <div className="space-y-3 border-b border-black/15 p-4 dark:border-white/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Committed v{current.version} · Read only</h2>
            <button className={secondary} onClick={()=>reader.current?.close()}>Close</button>
          </div>
          <p className={muted}>{utc(current.committed_at)} · {STATUS_LABEL[current.content[reading].status]}</p>
          <select className={field} aria-label="Committed section" value={reading} onChange={e=>setReading(e.target.value)}>
            {SECTIONS.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <button className={primary} onClick={()=>{
            reader.current?.close();
            selectSection(reading);
            if(writable&&!editing)beginEdit();
            if(reading===selected){
              const heading=document.getElementById(sectionId(selected)+"-heading");
              heading?.focus({preventScroll:true});
              heading?.scrollIntoView?.({block:"start"});
            }
          }}>{writable?editing?"Resume editing here":initial.draft?"Edit working draft here":"Create draft here":"View working draft here"}</button>
        </div>
        <div key={reading} tabIndex={0} className="overflow-y-auto p-4">
          <SectionReading sectionKey={reading} content={current.content}/>
        </div>
      </div>}
    </dialog>}
    {initial.archived&&<p className={muted}>Archived Study · Read only</p>}
    {initial.protection==="recipient_e2ee_v1"&&<p className={muted}>Protocol metadata is managed storage, not recipient-only encrypted.</p>}
    <section id={`${navigationId}-draft-actions`} className={`${panel} scroll-mt-6`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold">Working draft</h2><p className={muted}>{(editing?editRevision>0:Boolean(initial.draft))?`${addressedCount(editing?editBase:saved)} of ${SECTIONS.length} sections addressed · ${initial.draft?.base_version?`Based on version ${initial.draft.base_version}`:"No base version"} · Coverage only, no readiness assessment`:"Not started"}</p></div>
        <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-black/10 px-3 py-1 text-xs dark:border-white/15">{current?`Version ${current.version} committed`:"No committed version"}</span>
        {savedCue("draft")}
        {viewCommitted}
        {current&&hasConfirmedDraft&&<span className={muted}>Saved draft {savedNotCommitted?"differs from":"matches"} v{current.version}</span>}
        {savedNotCommitted&&<span className="rounded-full border border-black/15 px-3 py-1 text-xs dark:border-white/20">Saved draft not committed</span>}
        {dirty&&<span className="rounded-full border border-black/15 px-3 py-1 text-xs dark:border-white/20">Unsaved changes</span>}</div>
      </div>
      {editing&&writable&&<div className="mt-4 border-t border-black/10 pt-4 dark:border-white/15">
        <div className="flex flex-wrap gap-2"><button id={`${navigationId}-save-draft`} className={`${primary} scroll-mt-6`} disabled={pending||stale||!!validation||(!dirty&&editRevision>0)} onClick={()=>saveDraft()}>Save draft</button><button className={secondary} disabled={pending} onClick={()=>{if(!dirty||window.confirm("Discard unsaved draft changes?")){setEditing(false);setTags({});setMessage(null);router.refresh();}}}>{dirty?"Cancel":"Done editing"}</button></div>
        <p className={`${muted} mt-2`}>Save draft includes changes across all sections.{initial.admin&&savedNotCommitted&&!dirty?" Finish editing to commit the saved draft.":""}</p>
        {stale&&<p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">The saved draft changed elsewhere. Your unsaved work is still here. Copy it if needed, then reload before saving.</p>}
        {validation&&<p className="mt-3 text-sm text-red-700 dark:text-red-300">{validation}</p>}
        {validation&&locateIssue()}
      </div>}
      {initial.admin&&writable&&initial.draft&&!editing&&!committed&&addressedCount(saved)>0&&<div className="mt-5 border-t border-black/10 pt-4 dark:border-white/15">
        {current&&<label className="grid gap-1 text-sm">Amendment reason<textarea className={field} value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000} rows={2} disabled={pending}/></label>}
        <p className={`${muted} mt-2`}>Commitments are immutable and use the current server time, not the intended start date.</p>
        <button className={`${primary} mt-3`} disabled={pending||(Boolean(current)&&!reason.trim())} onClick={()=>{if(window.confirm(`Commit version ${(current?.version??0)+1}? This snapshot cannot be edited.`))run({kind:"commit",revision:initial.draft!.revision,reason},"Protocol version committed.",()=>setReason(""));}}>Commit version</button>
      </div>}
      {feedback("draft")}
      {editing&&writable&&<p className={`${muted} mt-4`}>Do not enter participant data, allocation secrets or blinding mappings.</p>}
    </section>
    <div className="grid items-start gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside id={`${navigationId}-sections`} className="min-w-0 scroll-mt-6 lg:sticky lg:top-8 lg:-mr-4 lg:pr-4 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto">
        <label className="grid gap-1 text-sm font-medium lg:hidden">Protocol section<select aria-label="Protocol section" className={field} value={selected} disabled={pending} onChange={e=>selectSection(e.target.value)}>{sectionStates.map(({s,status,changed,localError,rejected})=><option key={s.key} value={s.key}>{s.label} — {status}{changed?" · Unsaved changes":""}{localError||rejected?" · Needs attention":""}</option>)}</select></label>
        <nav aria-label="Protocol sections" className="hidden flex-col gap-2 lg:flex">
          {sectionStates.map(({s,changed,localError,status,rejected})=>{
            const active=selected===s.key;
            return <button type="button" key={s.key} aria-current={active?"true":undefined} aria-controls={sectionId(s.key)} aria-label={`Open section: ${s.label}`} aria-describedby={`${sectionId(s.key)}-nav-status`} disabled={pending} onClick={()=>selectSection(s.key)} className={`min-w-40 rounded-xl border px-4 py-3 text-left transition disabled:opacity-60 lg:min-w-0 ${active?"border-black bg-black text-white dark:border-white dark:bg-white dark:text-black":"border-black/10 hover:border-black/30 dark:border-white/15 dark:hover:border-white/35"}`}>
              <span className="block text-sm font-medium">{s.label}</span><span id={`${sectionId(s.key)}-nav-status`} className={`mt-1 block text-xs ${active?"text-white/70 dark:text-black/60":"text-black/60 dark:text-white/60"}`}>{status}{changed?" · Unsaved changes":""}{localError||rejected?" · Needs attention":""}</span>
            </button>;
          })}
        </nav>
        <a href={`#${navigationId}-draft-actions`} className={`${muted} mt-3 inline-block underline underline-offset-4`}>Draft and version actions</a>
      </aside>
      <div className="min-w-0">
        {sectionStates.map(({s,prepared,changed,localError,status,rejected})=>{
          const section=content[s.key];
          const multiple=s.fields.length>1;
          const savedFields=Object.values(editBase[s.key].fields).some(v=>v!=="");
          const narrative=<div className="space-y-2">{s.fields.map(f=>
            <label key={f.key} className="mt-3 grid gap-1 text-sm">
              <span className={multiple||s.key==="background"?undefined:"sr-only"}>{f.label}</span>
              <textarea className={field} rows={3} maxLength={4000} disabled={pending} value={section.fields[f.key]}
                onChange={e=>{
                  const value=e.target.value;
                  setContent(p=>({...p,[s.key]:normalizeSection({...p[s.key],fields:{...p[s.key].fields,[f.key]:value}})}));
                }}/>
            </label>
          )}</div>;
          const actions=(atEnd=false)=><div className="flex flex-wrap items-center gap-2"><button type="button" className={primary} disabled={pending||stale||!changed||!!localError} id={atEnd&&selected===s.key?`${navigationId}-lower-save`:undefined} onClick={event=>saveDraft(s.key,atEnd?event.currentTarget:undefined)} aria-label={`${atEnd?"Save section at end":"Save section"}: ${s.label}`}>Save section</button><button type="button" className={secondary} disabled={pending||(!changed&&section===savable[s.key])} onClick={()=>cancelSection(s.key)} aria-label={`${atEnd?"Cancel section changes at end":"Cancel section changes"}: ${s.label}`}>Cancel changes</button>{savedCue(`section:${s.key}${atEnd?":end":""}`)}</div>;
          return <section key={s.key} id={sectionId(s.key)} data-protocol-section={s.key} aria-labelledby={`${sectionId(s.key)}-heading`} hidden={selected!==s.key} className={panel}>
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 id={`${sectionId(s.key)}-heading`} tabIndex={-1} className="scroll-mt-6 text-xl font-semibold">{s.label}</h3><p className={`${muted} mt-1`}>{changed?"Saved: ":""}{status}{changed?" · Unsaved changes":""}{localError||rejected?" · Needs attention":""}</p></div>
              <div className="flex flex-wrap gap-2">{viewCommitted}{editing&&writable?actions():writable&&<button className={secondary} disabled={pending} onClick={beginEdit}>{initial.draft?"Edit draft":"Create draft"}</button>}</div>
            </div>
            {editing&&writable?<div className="mt-4 border-t border-black/10 pt-2 dark:border-white/15">
              {localError&&<p className="mt-2 text-sm text-red-700 dark:text-red-300">{localError}{locateIssue(s.key,prepared?.fieldId)}{!validation && !pending && !stale && <a className="ml-2 underline" href={`#${navigationId}-save-draft`}>Go to Save draft</a>}</p>}
              {feedback(`section:${s.key}`)}
            <label className="mt-3 flex gap-2 text-sm"><input type="checkbox" checked={section.status==="not_applicable"} disabled={pending||(section.status!=="not_applicable"&&(Object.values(section.fields).some(v=>v!=="")||section.notes!==""||section.records.length>0||section.extras.length>0))} onChange={e=>changeApplicability(s.key,e.target.checked)}/>Not applicable</label>
            {section.status!=="not_applicable"&&<>
              {s.key==="background"&&narrative}
              <StructuredEditor returnToOccasion={s.key==="design"&&returnId&&content.collection.records.some(r=>r.id===returnId)?()=>{
                focusTarget.current=returnId;
                setReturnId("");
                selectSection("collection");
              }:undefined} visitPhases={id=>{setReturnId(id);focusTarget.current="phases";selectSection("design");}} suggestions={canSuggestNames(initial)?suggestions:undefined} section={section} sectionKey={s.key} content={content} disabled={pending} members={members} tags={tags} onTagChange={(key,value)=>{clearSuccess();setTags(t=>({...t,[key]:value}));}} onChange={next=>{
                clearSuccess();
                if(s.key==="background"){
                  const existing=new Set(section.records.map(row=>row.id));
                  setPlaceholders(previous=>new Set(next.records.filter(row=>
                    row.kind==="reference"&&(previous.has(row)||!existing.has(row.id))
                  )));
                }
                const removed=new Set(section.records.filter(r=>!next.records.some(n=>n.id===r.id)).map(r=>r.id));if(removed.size)setTags(t=>Object.fromEntries(Object.entries(t).filter(([k])=>!removed.has(k.split(":")[0]))));setContent(p=>({...p,[s.key]:next}));}}/>
              {s.key!=="background"&&<details className="mt-4 rounded-xl border border-black/10 p-4 dark:border-white/15"
                open={savedFields||(multiple&&editBase[s.key].notes!=="")}>
                <summary className="cursor-pointer text-sm font-medium">Narrative and rationale (optional)</summary>
                {multiple?<>
                  <textarea className={field+" mt-3"} rows={3} maxLength={4000} disabled={pending}
                    aria-label={s.label+" narrative"} value={section.notes} onChange={e=>{
                      const notes=e.target.value;
                      setContent(p=>({...p,[s.key]:normalizeSection({...p[s.key],notes})}));
                    }}/>
                  <details className="mt-3" open={savedFields}>
                    <summary className="cursor-pointer text-sm font-medium">Topic-specific fields</summary>
                    {narrative}
                  </details>
                </>:narrative}
              </details>}
              {(section.records.length>0||section.extras.length>0||section.notes!==""||Object.values(section.fields).some(Boolean))&&<details className="mt-4 rounded-xl border border-black/10 p-4 dark:border-white/15"><summary className="cursor-pointer text-sm font-medium">Preview structured summary and narrative</summary><div className="mt-2"><p className={`${muted} mb-3`}>Working copy · {changed?"Unsaved changes":"Saved content"}{pendingTags(tags,content,s.key)?" · Pending tags excluded":""}</p><SectionReading sectionKey={s.key} content={content}/></div></details>}
            </>}
              <div className="mt-5 border-t border-black/10 pt-4 dark:border-white/15">{actions(true)}<a href={`#${navigationId}-draft-actions`} className={`${muted} mt-3 inline-block underline underline-offset-4`}>Back to draft and version actions</a><a href={`#${navigationId}-sections`} className={`${muted} mt-3 ml-4 inline-block underline underline-offset-4 lg:hidden`}>Choose another section</a>{localError&&<p className="mt-2 text-sm text-red-700 dark:text-red-300">{localError}{locateIssue(s.key,prepared?.fieldId)}</p>}{feedback(`section:${s.key}:end`)}</div>
            </div>:selected===s.key&&<div className="mt-4 border-t border-black/10 pt-4 dark:border-white/15">
              <SectionReading sectionKey={s.key} content={saved}/>
            </div>}
          </section>;
        })}
      </div>
    </div>
    <details className={panel}><summary className="cursor-pointer text-lg font-semibold">Version history <span className="text-sm font-normal text-black/60 dark:text-white/60">({initial.versions.length})</span></summary>
      {!initial.versions.length&&<p className={`${muted} mt-3`}>No committed versions.</p>}
      {initial.versions.slice(0,versionLimit).map(v=><details key={v.version} className="mt-3 rounded-lg border border-black/10 p-3 dark:border-white/15"><summary className="cursor-pointer font-medium">Version {v.version} <span className="text-xs font-normal text-black/60 dark:text-white/60">{utc(v.committed_at)}</span></summary><p className={`${muted} mt-2`}>Committed by {actorLabel(v.committed_by)}</p>{v.reason&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">Amendment: {v.reason}</p>}{timingNote(v,initial.observations)&&<p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{timingNote(v,initial.observations)}</p>}<ReadContent content={v.content}/><a className={`${secondary} mt-3 inline-block`} href={`/studies/${studyId}/protocol/export?format=report&version=${v.version}`} download>Download version {v.version} report</a></details>)}
      {versionLimit<initial.versions.length&&<button className={`${secondary} mt-3`} onClick={()=>setVersionLimit(n=>n+10)}>Show more versions</button>}
    </details>
    <details className={panel}><summary className="cursor-pointer text-lg font-semibold">Research timeline and deviations <span className="text-sm font-normal text-black/60 dark:text-white/60">({initial.events.length} researcher {initial.events.length===1?"report":"reports"} · {timeline.length} total {timeline.length===1?"entry":"entries"})</span></summary>
      <p className={`${muted} mt-3`}>Zero reports alone cannot establish adherence. Commitments and reported records are ordered by server recording time. Platform observations use the original module timestamp and are live, viewer-authorized references. Current team membership is not a complete membership history.</p>
      {timeline.slice(0,timelineLimit).map(entry=>entry.type==="commit"?<div key={entry.key} className="mt-3 border-t border-black/10 pt-3 dark:border-white/15"><p className="text-sm font-medium">Protocol version {entry.version.version} committed</p><p className={muted}><TimelineTime value={entry.at}/> · Commitment</p></div>:entry.type==="observation"?<div key={entry.key} className="mt-3 border-t border-black/10 pt-3 dark:border-white/15"><p className="break-words text-sm font-medium">{entry.observation.label}</p><p className={muted}><TimelineTime value={entry.at}/> · Platform observed · {entry.observation.source}</p></div>:<details key={entry.key} className="mt-3 rounded-lg border border-black/10 p-3 dark:border-white/15"><summary className="cursor-pointer break-words text-sm font-medium">{entry.event.kind==="deviation"?"Deviation":"Milestone"}: {entry.event.title}</summary><p className={`${muted} mt-2`}>Researcher reported · Occurrence: {entry.event.occurred_on??"Unknown"} · Recorded: <TimelineTime value={entry.at}/>{entry.event.version?` · Version ${entry.event.version}`:""}</p><p className={muted}>Recorded by {actorLabel(entry.event.recorded_by)}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{entry.event.detail}</p><p className={`${muted} mt-2 break-all`}>Record ID: {entry.event.id}</p></details>)}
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
