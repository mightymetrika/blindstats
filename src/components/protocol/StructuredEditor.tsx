"use client";
import { PhaseDuration } from "./PhaseDuration";
import { durationFields } from "@/lib/protocol/phase-duration";
import type { CollectionNames } from "@/lib/protocol/collection-names";
import { CollectionNameChoices } from "./CollectionNameChoices";
import { useId, useState } from "react";
import { RECORDS, type FieldSpec } from "@/lib/protocol/structured-spec";
import { allEntries, isStructured, normalizeSection, valueLabel, type Entry, type Extra, type Value, type StructuredSection } from "@/lib/protocol/structured";
import { authoringLabel, tagError, type TagDrafts } from "@/lib/protocol/authoring";
import { SECTIONS, type AuthoringMember, type Protocol } from "@/lib/protocol/model";
const field="w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20 disabled:opacity-60";
const button="rounded-lg border border-black/15 px-3 py-1.5 text-sm font-medium dark:border-white/20 disabled:opacity-40";
const label="grid gap-1 text-sm";
const muted="text-xs text-black/60 dark:text-white/60";
const uid=()=>crypto.randomUUID();
const groupLabel=(name:string)=>name==="Hypothesis"?"Hypotheses":name==="Assignment stratum"?"Assignment strata":name==="Planned output or registration"?"Planned outputs or registrations":name==="Population or cohort"?"Populations or cohorts":name==="Condition or group"?"Conditions or groups":name==="Intervention or exposure"?"Interventions or exposures":`${name}s`;
const groupClass="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15";
const suggestions:Record<string,string[]>={"Design tags":["Randomized controlled trial","Single-group feasibility","Regression discontinuity","Quasi-experimental","Single-case","Observational","Qualitative","Mixed methods"],"Research roles":["Principal investigator","Statistician","Analyst","Outcome assessor","Data collector","Data custodian","Methodologist"],"Assignment method":["Random assignment","Matching","Nonrandom allocation"],"Classification":["Primary","Secondary","Exploratory","Confirmatory"]};
function Tags({fieldLabel,value,input,onInput,onChange,disabled}:{fieldLabel:string;value:string[];input:string;onInput:(v:string)=>void;onChange:(v:string[])=>void;disabled:boolean}){
 const issue=tagError(value,input);
 const listId=useId();const hints=suggestions[fieldLabel]??[];
 const add=()=>{const v=input.trim();if(v&&!value.includes(v)&&value.length<50){onChange([...value,v]);onInput("");}else if(value.includes(v))onInput("");};
 return <div className="space-y-2"><div className="flex flex-wrap gap-2">{value.map(v=><button type="button" key={v} disabled={disabled} aria-label={`Remove tag ${v}`} className={button} onClick={()=>onChange(value.filter(x=>x!==v))}>{v} ×</button>)}</div><div className="flex gap-2"><input data-pending-tag={input.trim()?fieldLabel:undefined} aria-describedby={issue?listId+"-hint":undefined} className={field+" min-w-0"} aria-label={`Add ${fieldLabel.toLowerCase()}`} placeholder={fieldLabel==="Classification"?"e.g. Primary":hints.length?`e.g. ${hints.slice(0,2).join(", ")}`:"Type a value"} list={listId} value={input} maxLength={200} disabled={disabled} onChange={e=>onInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();add();}}}/><button type="button" className={button+" shrink-0"} disabled={disabled||!input.trim()||value.length>=50} onClick={add}>Add</button><datalist id={listId}>{hints.filter(v=>!value.includes(v)).map(v=><option key={v} value={v}/>)}</datalist></div>{input.trim()&&<div id={listId+"-hint"} className={issue?"flex flex-wrap items-center gap-2 text-sm text-amber-800 dark:text-amber-200":muted}>
 {issue&&<span>{issue}</span>}
 <button type="button" className={issue?button:"underline"} disabled={disabled} onClick={()=>onInput("")}>Clear pending tag</button></div>}</div>;
}
function usesSchedule(entry:Entry) {
 return entry.kind==="occasion" && ("assessmentAnchor" in entry.values || "offsetDays" in entry.values);
}
// Only explicit analysis links count. A hypothesis does not imply a link to its question.
function AnalysisClassifications({entry,content,tags,disabled,onCopy}:{
 entry:Entry;content:Protocol;tags:TagDrafts;disabled:boolean;onCopy:(values:string[])=>void;
}){
 const questions=content.questions;
 const records=isStructured(questions)?questions.records:[];
 const links=(field:string,kind:string)=>{
   const ids=entry.values[field];
   return Array.isArray(ids)?ids.map(id=>{
     const source=records.find(row=>row.id===id&&row.kind===kind);
     const values=source?.values.classification;
     return {
       id,label:source?authoringLabel(content,source):RECORDS[kind].label,
       values:Array.isArray(values)?values:[],
       pending:source?tags[id+":classification"]?.trim():"",
       available:!!source
     };
   }):[];
 };
 const sources=[...links("questions","question"),...links("hypotheses","hypothesis")];
 if(!sources.length)return null;
 const shared=sources[0].values;
 const canCopy=!entry.values.classification&&!tags[entry.id+":classification"]&&shared.length>0&&
   sources.every(s=>s.available&&!s.pending&&s.values.length===shared.length&&shared.every(tag=>s.values.includes(tag)));
 return <div className="space-y-2 border-l-2 border-black/20 pl-3 text-sm dark:border-white/30">
   {sources.map(s=><p key={s.id}>
     <span className="font-medium">{s.label}</span> · {s.available?s.values.join(", ")||(s.pending?"":"Unclassified"):"Unavailable"}
     {s.pending&&<span>{s.values.length?" · ":""}Pending: {s.pending}</span>}
   </p>)}
   {canCopy&&<button type="button" disabled={disabled} className={button}
     onClick={()=>onCopy([...shared])}>Use linked classification</button>}
 </div>;
}

// Keep the ordinal and add distinguishing context only for collisions.
function variableContext(entry:Entry, records:Entry[]) {
 if(entry.kind!=="variable" || !records.some(other=>other.id!==entry.id && other.kind==="variable" && other.name.trim()===entry.name.trim())) return "";
 const {definition,scale}=entry.values;
 const plans=records.filter(p=>p.kind==="measurement" && p.name.trim() && Array.isArray(p.values.variables) && p.values.variables.includes(entry.id));
 const parts=[plans.length ? "Measurement plan: "+plans.map(p=>p.name).join(", ") : "",definition,scale];
 return parts.filter((part):part is string=>typeof part==="string"&&!!part.trim()).join(" · ") || "No definition, coding or named measurement plan yet.";
}
function ValueEditor({visitPhases,fieldKey,spec,value,onChange,disabled,content,entry,members,tagInput,onTagInput}:{visitPhases?:(id:string)=>void;fieldKey:string;spec:FieldSpec;value:Value|undefined;onChange:(v:Value|undefined)=>void;disabled:boolean;content:Protocol;entry:Entry;members:AuthoringMember[];tagInput:string;onTagInput:(v:string)=>void}){
 const errorId=useId();
 const scheduledField=usesSchedule(entry);
 const issue=scheduledField && fieldKey==="assessmentAnchor" && !value ? "Choose the phase date to count from."
   : scheduledField && fieldKey==="offsetDays" && (typeof value!=="number" || !Number.isInteger(value) || Math.abs(value)>36500)
   ? "Enter a whole number from −36500 to 36500. Use 0 for the same day." : "";
 const invalid=issue ? {"aria-invalid":true,"aria-describedby":errorId} as const : {};
 const hint=issue && <p id={errorId} className="text-sm text-red-700 dark:text-red-300">{issue}</p>;
 if(spec.type==="refs"){
  const entries=allEntries(content);const choices=entries.filter(e=>e.id!==entry.id&&spec.targets?.includes(e.kind));const selected=Array.isArray(value)?value:[];
  const scheduled=usesSchedule(entry) && spec.targets?.includes("phase");
  const validLink=selected.length===1 && choices.some(e=>e.id===selected[0]);
  return <fieldset tabIndex={scheduled?-1:undefined} aria-invalid={scheduled&&!validLink||undefined} className="space-y-1"><legend className="text-sm">{spec.label}</legend>
   {scheduled&&<p role="status" className={validLink?"text-sm":"text-sm text-red-700 dark:text-red-300"}>{validLink?"One phase linked for scheduling.":selected.length>1?"Keep exactly one phase for scheduling. Deselect the other phases.":"Select exactly one phase for scheduling."}</p>}
   {!choices.length&&(scheduled&&visitPhases?
     <div className="space-y-1">
       <p className={muted}>No Study phases yet. Your edits will stay here.</p>
       <button type="button" className={button} disabled={disabled} onClick={()=>visitPhases(entry.id)}>Go to Study phases to add one</button>
     </div>:<p className={muted}>Add corresponding entries in the protocol to link them here.</p>)}{[...choices.map(e=>({id:e.id,name:authoringLabel(content,e)})),...selected.filter(id=>!choices.some(e=>e.id===id)).map((id,i)=>({id,name:`Unavailable reference ${i+1}`}))].map(e=>{
     const variable=choices.find(v=>v.id===e.id && v.kind==="variable");
     const detail=variable ? variableContext(variable,entries) : "";
     const descriptionId=errorId+"-"+e.id;
     return <div key={e.id}><label className="flex gap-2 text-sm"><input type="checkbox" aria-describedby={detail?descriptionId:undefined} checked={selected.includes(e.id)} disabled={disabled} onChange={ev=>{const next=ev.target.checked?[...selected,e.id]:selected.filter(id=>id!==e.id);onChange(next.length?next:undefined);}}/>{e.name}</label>
       {detail&&<p id={descriptionId} className={muted+" ml-5 max-h-24 overflow-auto"}>{detail}</p>}
     </div>;
   })}</fieldset>;
 }
 if(spec.type==="tags")return <div className="space-y-1"><p className="text-sm">{spec.label}</p><Tags fieldLabel={spec.label} value={Array.isArray(value)?value:[]} input={tagInput} onInput={onTagInput} disabled={disabled} onChange={v=>onChange(v.length?v:undefined)}/></div>;
 if(spec.type==="account")return <label className={label}>{spec.label}<select aria-label={spec.label} className={field} disabled={disabled} value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value||undefined)}><option value="">Not linked</option>{typeof value==="string"&&!members.some(m=>m.id===value)&&<option value={value}>Previously linked account</option>}{members.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select><span className={muted}>Optional link to a current Study member. Does not grant access. Research roles describe planned work only.</span></label>;
 if(spec.type==="choice"||spec.type==="boolean")return <><label className={label}>{spec.label}<select {...invalid} className={field} disabled={disabled} value={value===undefined?"":String(value)} onChange={e=>onChange(e.target.value===""?undefined:spec.type==="boolean"?e.target.value==="true":e.target.value)}><option value="">Unspecified</option>{spec.type==="boolean"?<><option value="true">Yes</option><option value="false">No</option></>:spec.options?.map(v=><option key={v}>{v}</option>)}</select></label>{hint}</>;
 if(spec.type==="text")return <label className={label}>{spec.label}<textarea className={field} disabled={disabled} maxLength={4000} rows={2} placeholder={spec.label==="Contact or username"?"Username, email or other contact (optional)":undefined} value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value||undefined)}/></label>;
 return <><label className={label}>{spec.label}<input {...invalid} {...(fieldKey==="offsetDays"?{min:-36500,max:36500}:{})} className={field} type={spec.type==="number"?"number":"date"} step={fieldKey==="offsetDays"?1:spec.type==="number"?"any":undefined} disabled={disabled} value={value===undefined?"":String(value)} onChange={e=>onChange(e.target.value===""?undefined:spec.type==="number"?Number(e.target.value):e.target.value)}/></label>{hint}</>;
}
function Extras({items,disabled,onChange,addLabel}:{items:Extra[];disabled:boolean;onChange:(v:Extra[])=>void;addLabel:string}){
 const update=(id:string,patch:Partial<Extra>)=>onChange(items.map(e=>e.id===id?{...e,...patch}:e));
 return <div className="space-y-2">{items.map(e=><div key={e.id} className="grid gap-2 rounded-lg border border-black/10 p-3 dark:border-white/15"><label className={label}>Field label<input className={field} placeholder="e.g. Notes" maxLength={200} value={e.label} disabled={disabled} onChange={ev=>update(e.id,{label:ev.target.value})}/></label><label className={label}>Value type<select className={field} disabled={disabled} value={e.type} onChange={ev=>{const type=ev.target.value as Extra["type"];update(e.id,{type,value:""});}}>{["text","number","date","boolean"].map(t=><option key={t} value={t}>{t}</option>)}</select></label><label className={label}>Value{e.type==="boolean"?<select className={field} disabled={disabled} value={String(e.value)} onChange={ev=>update(e.id,{value:ev.target.value===""?"":ev.target.value==="true"})}><option value="">Select value</option><option value="true">Yes</option><option value="false">No</option></select>:e.type==="text"?<textarea className={field} rows={2} disabled={disabled} maxLength={4000} value={String(e.value)} onChange={ev=>update(e.id,{value:ev.target.value})}/>:<input className={field} disabled={disabled} type={e.type} step={e.type==="number"?"any":undefined} value={String(e.value)} onChange={ev=>update(e.id,{value:e.type==="number"&&ev.target.value!==""?Number(ev.target.value):ev.target.value})}/>}</label><button type="button" className={`${button} justify-self-start`} disabled={disabled} onClick={()=>onChange(items.filter(x=>x.id!==e.id))}>Remove field</button></div>)}<button type="button" className={button} disabled={disabled||items.length>=30} onClick={()=>onChange([...items,{id:uid(),label:"",type:"text",value:""}])}>{addLabel}</button></div>;
}
// A newly added hypothesis/stratum is linked to the context it was created from.
// The record remains independently identifiable and its links are still editable.
const childrenByKind:Record<string,{kind:string;field:string;label:string}>={variable:{kind:"outcome",field:"variables",label:"Add linked outcome"},outcome:{kind:"measurement",field:"outcomes",label:"Add linked measurement plan"},question:{kind:"hypothesis",field:"questions",label:"Add linked hypothesis"},assignment:{kind:"stratum",field:"plans",label:"Add linked stratum"}};
// Both ends edit the same ID list on the design component.
const designLinkField:Partial<Record<string,string>>={unit:"units",condition:"conditions",phase:"phases"};
const designChoices:FieldSpec={label:"Design components",type:"refs",targets:["design"]};

export function StructuredEditor({returnToOccasion,visitPhases,suggestions,section,content,sectionKey,onChange,disabled,members,tags,onTagChange}:{returnToOccasion?:()=>void;visitPhases?:(id:string)=>void;suggestions?:CollectionNames;section:StructuredSection;content:Protocol;sectionKey:string;onChange:(s:StructuredSection)=>void;disabled:boolean;members:AuthoringMember[];tags:TagDrafts;onTagChange:(key:string,value:string)=>void}){
 const [newEntry,setNewEntry]=useState("");
 const designs=sectionKey==="design"?section.records.filter(entry=>entry.kind==="design"):[];
 const designLinks=(target:Entry,fieldKey:string)=>{
   const linked=designs.filter(design=>{
     const ids=design.values[fieldKey];
     return Array.isArray(ids)&&ids.includes(target.id);
   }).map(design=>design.id);
   return <ValueEditor fieldKey={fieldKey} spec={designChoices} value={linked} content={content}
     entry={target} members={members} disabled={disabled} tagInput="" onTagInput={()=>{}}
     onChange={value=>{
       const selected=new Set(Array.isArray(value)?value:[]);
       const records=section.records.map(design=>{
         if(design.kind!=="design")return design;
         const current=design.values[fieldKey];
         const ids=Array.isArray(current)?current:[];
         const checked=selected.has(design.id);
         if(checked===ids.includes(target.id))return design;
         const next=checked?[...ids,target.id]:ids.filter(id=>id!==target.id);
         const values={...design.values};
         if(next.length)values[fieldKey]=next;
         else delete values[fieldKey];
         return {...design,values};
       });
       change({records});
     }}/>;
 };
 const change=(patch:Partial<StructuredSection>)=>onChange(normalizeSection({...section,...patch}));
 const recordChange=(entry:Entry)=>change({records:section.records.map(r=>r.id===entry.id?entry:r)});
 const add=(kind:string,values:Entry["values"]={},name="")=>{const id=uid();setNewEntry(id);change({records:[...section.records,{id,kind,name,notes:"",values,extras:[]}]});};
 const recordLabel=(r:Entry)=>r.kind==="member"&&!r.name.trim()&&typeof r.values.account==="string"?members.find(m=>m.id===r.values.account)?.label??authoringLabel(content,r):authoringLabel(content,r);
 return <div className="mt-3 space-y-3 [overflow-wrap:anywhere]">
 {Object.entries(RECORDS).filter(([,s])=>s.section===sectionKey).map(([kind,spec])=><section data-entry-group={kind} tabIndex={-1} key={kind} className={groupClass}><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">{groupLabel(spec.label)}</h4><button type="button" className={button} disabled={disabled||section.records.length>=100} onClick={()=>add(kind)}>+ Add {spec.label.toLowerCase()}</button></div>
 <CollectionNameChoices options={suggestions} kind={kind} records={section.records} disabled={disabled} onAdd={name=>add(kind,{},name)}/>
 {section.records.filter(r=>r.kind===kind).map(r=>{
 const context=variableContext(r,section.records);
 const child=childrenByKind[r.kind];const linked=child?section.records.filter(e=>e.kind===child.kind&&Array.isArray(e.values[child.field])&&(e.values[child.field] as string[]).includes(r.id)):[];
 const renderValue=([key,f]:[string,FieldSpec])=>{const control=<ValueEditor visitPhases={visitPhases} fieldKey={key} key={key} spec={f} value={r.values[key]} content={content} entry={r} members={members} disabled={disabled} tagInput={tags[`${r.id}:${key}`]??""} onTagInput={v=>onTagChange(`${r.id}:${key}`,v)} onChange={v=>{const values={...r.values};if(v===undefined)delete values[key];else values[key]=v;recordChange({...r,values});}}/>;
   if(r.kind==="analysis"&&key==="classification"&&(r.values.questions||r.values.hypotheses))return <div key={key} className="space-y-2">
     {control}
     <AnalysisClassifications entry={r} content={content} tags={tags} disabled={disabled}
       onCopy={classification=>recordChange({...r,values:{...r.values,classification}})}/>
   </div>;
   return r.kind==="outcome"&&key==="definition" ? <div key={key}>{control}
     <p className={muted+" mt-1"}>For a derived outcome, specify the calculation and time window.</p>
   </div> : control;
 };
 const ids=r.values.questions;
 const linkedQuestions=r.kind==="hypothesis"&&Array.isArray(ids)
   ?section.records.filter(q=>q.kind==="question"&&ids.includes(q.id)&&typeof q.values.question==="string"&&q.values.question.trim())
   :[];
 const sourceId=r.kind==="hypothesis"&&Array.isArray(r.values.questions)&&r.values.questions.length===1?r.values.questions[0]:null;
 const source=sourceId?section.records.find(q=>q.kind==="question"&&q.id===sourceId):undefined;
 const classes=source?.values.classification;
 const designField=designs.length?designLinkField[r.kind]:undefined;
 const referenceFields=Object.entries(spec.fields).filter(([,f])=>f.type==="refs");
 return <details data-entry-id={r.id} tabIndex={-1} key={r.id} className="rounded-lg border border-black/10 p-3 dark:border-white/15" ref={node=>{if(node&&r.id===newEntry&&!node.dataset.newEntryOpened){node.dataset.newEntryOpened="true";node.open=true;node.querySelector<HTMLInputElement>('input[data-entry-name]')?.focus();}}}><summary className="cursor-pointer text-sm font-medium">{recordLabel(r)}{context&&<span className={muted+" line-clamp-2 font-normal"}>{context}</span>}{linked.length>0&&<span className={muted}> · {linked.length} linked {(linked.length===1?RECORDS[child.kind].label:groupLabel(RECORDS[child.kind].label)).toLowerCase().replace("assignment stratum","stratum").replace("assignment strata","strata")}</span>}</summary><div className="mt-3 grid gap-3">
 {source&&<div className="space-y-2 text-sm">
   <p>Linked to {authoringLabel(content,source)}</p>
   <div className="flex flex-wrap gap-2 empty:hidden">
    {!r.name&&source.name.trim()&&<button type="button" className={button} disabled={disabled} onClick={()=>recordChange({...r,name:source.name})}>Use question name: {source.name}</button>}
    {!r.values.classification&&!tags[r.id+":classification"]&&Array.isArray(classes)&&classes.length>0&&<button type="button" className={button} disabled={disabled} onClick={()=>recordChange({...r,values:{...r.values,classification:[...classes]}})}>Use question classification: {classes.join(", ")}</button>}
   </div>
 </div>}
 <label className={label}>{spec.label} name<input data-entry-name="true" className={field} disabled={disabled} maxLength={200} placeholder="Short label (optional)" value={r.name} onChange={e=>recordChange({...r,name:e.target.value})}/></label>
 {linkedQuestions.map(q=>{
   const wording=<p className="whitespace-pre-wrap text-sm">{String(q.values.question)}</p>;
   const title=authoringLabel(content,q);
   return linkedQuestions.length>1||String(q.values.question).length>240
     ?<details key={q.id} className="text-sm"><summary className="cursor-pointer underline">Read {title}</summary>{wording}</details>
     :<div key={q.id} className="border-l-2 border-black/20 pl-3 dark:border-white/30">
        {!source&&<p className={muted}>{title}</p>}{wording}
      </div>;
 })}
 {(r.kind==="outcome"||r.kind==="measurement")&&section.records.filter(v=>v.kind==="variable"&&Array.isArray(r.values.variables)&&r.values.variables.includes(v.id)).map(v=>{
   const {definition,scale}=v.values;
   return <div key={v.id} className="space-y-1 border-l-2 border-black/20 pl-3 text-sm [overflow-wrap:anywhere] dark:border-white/30">
     <p className="font-medium">{authoringLabel(content,v)}</p>
     {typeof definition==="string"&&<p className="whitespace-pre-wrap">{definition}</p>}
     {typeof scale==="string"&&<p>Scale or coding: {scale}</p>}
     {r.kind==="outcome"&&!r.values.definition&&typeof definition==="string"&&definition.trim()&&
       <button type="button" className={button} disabled={disabled} onClick={()=>recordChange({...r,values:{...r.values,definition}})}>Copy as starting outcome definition</button>}
   </div>;
 })}
 {r.kind==="measurement"&&section.records.filter(o=>o.kind==="outcome"&&Array.isArray(r.values.outcomes)&&r.values.outcomes.includes(o.id)).map(o=>
   <div key={o.id} className="space-y-1 text-sm [overflow-wrap:anywhere]">
     <p className="font-medium">{authoringLabel(content,o)}</p>
     {typeof o.values.definition==="string"&&<p>{o.values.definition}</p>}
     {section.records.filter(v=>v.kind==="variable"&&Array.isArray(o.values.variables)&&o.values.variables.includes(v.id)&&!(Array.isArray(r.values.variables)&&r.values.variables.includes(v.id))).map(v=>
       <button key={v.id} type="button" className={button} disabled={disabled||(Array.isArray(r.values.variables)&&r.values.variables.length>=50)} onClick={()=>recordChange({...r,values:{...r.values,variables:[...(Array.isArray(r.values.variables)?r.values.variables:[]),v.id]}})}>Link {authoringLabel(content,v)}{typeof v.values.definition==="string"&&` — ${v.values.definition.length>140?v.values.definition.slice(0,140)+"…":v.values.definition}`}</button>)}
   </div>)}
 {r.kind==="phase"&&<PhaseDuration values={r.values} disabled={disabled} onChange={values=>recordChange({...r,values})}/>}
 {Object.entries(spec.fields).sort(([a],[b])=>Number(b==="account")-Number(a==="account")).filter(([k,f])=>f.type!=="refs"&&(r.kind!=="occasion"||(k!=="assessmentAnchor"&&k!=="offsetDays"))&&(r.kind!=="phase"||!Object.hasOwn(durationFields,k))).map(renderValue)}
 {designField&&designLinks(r,designField)}
 {referenceFields.length>0&&<details className="rounded-lg border border-black/10 p-2 dark:border-white/15" open={r.kind==="occasion"||r.kind==="hypothesis"||r.kind==="stratum"||r.kind==="design"||referenceFields.some(([key])=>Object.hasOwn(r.values,key))}><summary className="cursor-pointer text-sm font-medium">{usesSchedule(r)?"Related protocol entries (one phase required)":"Related protocol entries (optional)"}</summary><div className="mt-2 grid gap-3">{referenceFields.map(renderValue)}</div></details>}
 {r.kind==="occasion"&&<details className="rounded-lg border border-black/10 p-2 dark:border-white/15" open={usesSchedule(r)}>
   <summary className="cursor-pointer text-sm font-medium">{usesSchedule(r)?"Phase schedule":"Schedule by Study phase (optional)"}</summary>
   <div className="mt-2 grid gap-3">
     <p className={muted}>Link one Study phase. Use 0 for the same day, −1 for the day before or 1 for the day after.</p>
     {renderValue(["assessmentAnchor",spec.fields.assessmentAnchor])}
     {renderValue(["offsetDays",spec.fields.offsetDays])}
     {usesSchedule(r)&&<div className="flex flex-wrap gap-2">
       {visitPhases&&<button type="button" className={button} disabled={disabled} onClick={()=>visitPhases(r.id)}>Go to Study phases</button>}
       <button type="button" className={button} disabled={disabled} onClick={event=>{
         const values={...r.values};
         delete values.assessmentAnchor;
         delete values.offsetDays;
         event.currentTarget.closest("details")?.querySelector("summary")?.focus();
         recordChange({...r,values});
       }}>Clear schedule only</button>
       <p className={muted}>Clearing keeps the occasion, timing and links.</p>
     </div>}
   </div>
 </details>}
 {r.kind==="stratum"&&<p className={muted}>Link multiple plans only if this definition, capacity and allocation targets apply to all of them. Otherwise add separate strata.</p>}{child&&<div className="space-y-2">{linked.length>0&&<p className={muted}>{linked.map(e=>authoringLabel(content,e)).join("; ")}</p>}<button type="button" className={button} disabled={disabled||section.records.length>=100} onClick={()=>add(child.kind,{[child.field]:[r.id]})}>+ {child.label}</button></div>}{r.notes!==""&&<label className={label}>Existing notes<textarea className={field} disabled={disabled} maxLength={4000} rows={2} value={r.notes} onChange={e=>recordChange({...r,notes:e.target.value})}/></label>}<Extras items={r.extras} disabled={disabled} addLabel="+ Add entry field" onChange={extras=>recordChange({...r,extras})}/><button type="button" className={`${button} justify-self-start`} disabled={disabled} onClick={()=>{if(window.confirm(`Remove ${recordLabel(r)} from the working draft?`))change({records:section.records.filter(x=>x.id!==r.id)});}}>Remove entry</button></div></details>;
 })}
 {kind==="phase"&&returnToOccasion&&<button type="button" className={button} disabled={disabled} onClick={returnToOccasion}>Return to assessment occasion</button>}
 </section>)}
 <section className={groupClass}><h4 className="text-sm font-semibold">Additional section fields</h4>{SECTIONS.find(s=>s.key===sectionKey)?.fields.length===1&&section.notes!==""&&<label className={label}>Existing section notes<textarea className={field} rows={2} maxLength={4000} value={section.notes} disabled={disabled} onChange={e=>change({notes:e.target.value})}/></label>}
 <Extras items={section.extras} disabled={disabled} addLabel="+ Add section field" onChange={extras=>change({extras})}/></section></div>;
}
export function StructuredRead({section,content,grouped=false}:{section:Protocol[string];content:Protocol;grouped?:boolean}){
 if(!isStructured(section))return null;
 const extras=(items:Extra[])=>items.map(e=><div key={e.id}><dt className="font-medium">{e.label}</dt><dd className="whitespace-pre-wrap break-words">{typeof e.value==="boolean"?e.value?"Yes":"No":String(e.value)}</dd></div>);
 const renderEntry=(e:Entry,nested=false)=><div key={e.id} className="rounded-lg border border-black/10 p-3 dark:border-white/15">{(e.kind!=="reference"||e.name.trim()||!e.values.citation)&&<p className="font-medium">{authoringLabel(content,e)}</p>}{e.kind==="hypothesis"&&!e.values.hypothesis&&<p className={muted}>Hypothesis statement not entered</p>}
 <dl className="mt-2 grid gap-2">{Object.entries(RECORDS[e.kind].fields).filter(([k])=>Object.hasOwn(e.values,k)&&!(nested&&k==="questions")).map(([k,f])=><div key={k}><dt className={e.kind==="reference"?"sr-only":"font-medium"}>{f.label}</dt><dd className="whitespace-pre-wrap break-words">{f.type==="account"?"Linked Study account recorded":f.type==="refs"&&Array.isArray(e.values[k])?(e.values[k] as string[]).map(id=>{const target=allEntries(content).find(r=>r.id===id);return target?authoringLabel(content,target):"Unavailable reference";}).join(", "):valueLabel(content,f,e.values[k])}</dd></div>)}{e.notes&&<div><dt className="font-medium">Notes</dt><dd className="whitespace-pre-wrap break-words">{e.notes}</dd></div>}{extras(e.extras)}</dl></div>;
 const sectionFields=<>{section.notes&&<p className="whitespace-pre-wrap break-words">Notes: {section.notes}</p>}<dl className="grid gap-2">{extras(section.extras)}</dl></>;
 // Group only unambiguous links. Shared and unresolved links retain their full reference list.
 const pairs=new Map<string,Entry[]>();
 const other:Entry[]=[];
 const questions=section.records.filter(e=>e.kind==="question");
 for(const e of section.records){
   if(e.kind!=="hypothesis")continue;
   const ids=e.values.questions;
   if(Array.isArray(ids)&&ids.length===1&&questions.some(q=>q.id===ids[0])){
     pairs.set(ids[0],[...(pairs.get(ids[0])??[]),e]);
   }else other.push(e);
 }
 const byQuestion=questions.length>0;
 return <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
 {byQuestion&&<>
   {questions.map(q=><div key={q.id}>{renderEntry(q)}
    {pairs.has(q.id)&&<div className="ml-3 space-y-2 border-l-2 border-black/20 pl-3 pt-2 dark:border-white/30">
     <h5 className={muted}>Linked to this question</h5>
     {pairs.get(q.id)?.map(h=>renderEntry(h,true))}
    </div>}
   </div>)}
   {other.length>0&&<section className="space-y-2"><h4 className="font-semibold">Other hypotheses</h4>{other.map(e=>renderEntry(e))}</section>}
 </>}
 {grouped?Object.entries(RECORDS).filter(([kind])=>!(byQuestion&&["question","hypothesis"].includes(kind))&&section.records.some(r=>r.kind===kind)).map(([kind,spec])=><section data-entry-group={kind} tabIndex={-1} key={kind} className={groupClass}><h4 className="text-sm font-semibold">{groupLabel(spec.label)}</h4>{section.records.filter(r=>r.kind===kind).map(e=>renderEntry(e))}</section>):section.records.filter(e=>!byQuestion||!["question","hypothesis"].includes(e.kind)).map(e=>renderEntry(e))}{grouped?(section.notes||section.extras.length>0)&&<section className={groupClass}><h4 className="text-sm font-semibold">Additional section fields</h4>{sectionFields}</section>:sectionFields}</div>;
}
