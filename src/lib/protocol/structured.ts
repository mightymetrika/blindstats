import { durationError } from "./phase-duration";
import { RECORDS, type FieldSpec } from "./structured-spec";
import type { Protocol, Section, SectionStatus } from "./model";
export type Scalar = string | number | boolean;
export type Value = Scalar | string[];
export type Extra = {id:string;label:string;type:"text"|"number"|"boolean"|"date";value:Scalar};
export type Entry = {id:string;kind:string;name:string;notes:string;values:Record<string,Value>;extras:Extra[]};
export type StructuredSection = Section & {notes:string;records:Entry[];extras:Extra[]};
export type StructuredProtocol = Record<string,StructuredSection>;
export const MAX_PROTOCOL_BYTES=262144;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v:unknown,max=4000):v is string=>typeof v==="string"&&v.length<=max&&!v.includes("\u0000");
const date=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=="0000"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export const isStructured=(s:Section):s is StructuredSection=>Object.hasOwn(s,"records");
export function upgradeProtocol(p:Protocol):StructuredProtocol {
 return Object.fromEntries(Object.entries(p).map(([k,s])=>[k,isStructured(s)?structuredClone(s):{...structuredClone(s),notes:"",records:[],extras:[]}]));
}
export function derivedStatus(s:StructuredSection):SectionStatus {
 return s.status==="not_applicable"?"not_applicable":Object.values(s.fields).some(v=>v.trim())||s.notes.trim()||s.records.length||s.extras.length?"specified":"unspecified";
}
export function normalizeSection(s:StructuredSection):StructuredSection{return {...s,status:derivedStatus(s)};}
export function canonical(v:unknown):string {
 if(Array.isArray(v))return `[${v.map(canonical).join(",")}]`;
 if(object(v))return `{${Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")}}`;
 return JSON.stringify(v);
}
export function allEntries(p:Protocol):Entry[]{return Object.values(p).flatMap(s=>isStructured(s)?s.records:[]);}
export function entryLabel(e:Entry){return `${e.name.trim()||RECORDS[e.kind]?.label||e.kind} (${e.id.slice(0,8)})`;}
export function valueLabel(p:Protocol,field:FieldSpec,v:Value){
 if(field.type==="refs"&&Array.isArray(v)){const entries=allEntries(p);return v.map(id=>{const found=entries.find(e=>e.id===id);return found?entryLabel(found):id;}).join(", ");}
 if(typeof v==="boolean")return v?"Yes":"No";
 return Array.isArray(v)?v.join(", "):String(v);
}
function validValue(spec:FieldSpec,v:unknown):boolean {
 switch(spec.type){
 case "text":return text(v)&&!!v.trim();
 case "number":return typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=1e12;
 case "boolean":return typeof v==="boolean";
 case "date":return date(v);
 case "choice":return typeof v==="string"&&!!spec.options?.includes(v);
 case "account":return typeof v==="string"&&uuid.test(v);
 case "tags":case "refs":return Array.isArray(v)&&v.length>0&&v.length<=50&&new Set(v).size===v.length&&v.every(x=>text(x,200)&&!!x.trim()&&(spec.type!=="refs"||uuid.test(x)));
 }
}
export function structuredError(p:unknown,sections:readonly {key:string;label?:string;fields:readonly {key:string;label?:string}[]}[]):string|null {
 const invalid="Check incomplete additional fields, structured values, and section applicability.";
 if(!object(p)||Object.keys(p).length!==sections.length)return invalid;
 if(new TextEncoder().encode(JSON.stringify(p)).length>MAX_PROTOCOL_BYTES)return "Total protocol size exceeds 256 KiB.";
 const ids=new Set<string>(), entries=new Map<string,Entry>();
 const id=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v)&&!ids.has(v)&&!!ids.add(v);
 const extra=(v:unknown)=>object(v)&&exact(v,["id","label","type","value"])&&id(v.id)&&text(v.label,200)&&!!v.label.trim()&&typeof v.type==="string"&&["text","number","boolean","date"].includes(v.type)&&validValue({label:"",type:v.type as Extra["type"]},v.value);
 for(const s of sections){
  const sectionLabel=s.label??s.key;
  const x=p[s.key];if(!object(x)||!exact(x,["status","fields","notes","records","extras"])||!object(x.fields)||!exact(x.fields,s.fields.map(f=>f.key))||!Object.values(x.fields).every(v=>text(v))||!text(x.notes)||!Array.isArray(x.records)||x.records.length>100||!Array.isArray(x.extras)||x.extras.length>30||!x.extras.every(extra))return `${sectionLabel}: check narrative, applicability and additional field labels/values.`;
  for(const [index,e] of x.records.entries()){
   const location=`${sectionLabel} — ${object(e)&&typeof e.name==="string"&&e.name.trim()?e.name:object(e)&&typeof e.kind==="string"?RECORDS[e.kind]?.label??"Entry":"Entry"} (entry ${index+1})`;
   if(!object(e)||!exact(e,["id","kind","name","notes","values","extras"])||!id(e.id)||typeof e.kind!=="string"||!Object.hasOwn(RECORDS,e.kind)||RECORDS[e.kind].section!==s.key||!text(e.name,200)||!text(e.notes)||!object(e.values)||!Array.isArray(e.extras)||e.extras.length>30||!e.extras.every(extra))return `${location}: check the entry and its additional field labels/values.`;
   const spec=RECORDS[e.kind];for(const [k,v] of Object.entries(e.values))if(!Object.hasOwn(spec.fields,k)||!validValue(spec.fields[k],v))return `${location}: check ${spec.fields[k]?.label??k}.`;
   if(!e.name.trim()&&!e.notes.trim()&&!Object.keys(e.values).length&&!e.extras.length)return `${location}: enter some information or remove the empty entry.`;
   if((e.kind==="sample"&&Object.hasOwn(e.values,"target")&&(!Number.isInteger(e.values.target)||Number(e.values.target)<1))||(e.kind==="stratum"&&Object.hasOwn(e.values,"capacity")&&(!Number.isInteger(e.values.capacity)||Number(e.values.capacity)<1)))return `${location}: sample sizes and capacities must be positive integers.`;
   if(e.kind==="occasion" && ("assessmentAnchor" in e.values || "offsetDays" in e.values)){
    const {phases,assessmentAnchor,offsetDays}=e.values;
    if(!assessmentAnchor || !Array.isArray(phases) || phases.length!==1 || typeof offsetDays!=="number" || !Number.isInteger(offsetDays) || Math.abs(offsetDays)>36500)
      return location+": for scheduling, link exactly one Study phase, choose a date and enter a whole-day offset from -36500 to 36500.";
   }
   if(e.kind==="phase"){const issue=durationError(e.values as Entry["values"]);if(issue)return location+": "+issue;}
   entries.set(e.id,e as Entry);
  }
  const filled=Object.values(x.fields).some(v=>(v as string).trim())||x.notes.trim()||x.records.length||x.extras.length;
  if(x.status==="not_applicable"?filled:x.status!==(filled?"specified":"unspecified"))return `${sectionLabel}: check section applicability and content.`;
 }
 for(const e of entries.values())for(const [k,v] of Object.entries(e.values)){
  const spec=RECORDS[e.kind].fields[k];
  if(spec.type==="refs"&&Array.isArray(v)&&v.some(id=>id===e.id||!spec.targets?.includes(entries.get(id)?.kind??"")))return `${sections.find(s=>s.key===RECORDS[e.kind].section)?.label??RECORDS[e.kind].section} — ${e.name||RECORDS[e.kind].label}: ${spec.label} reference points to a missing or incompatible entry.`;
 }
 return null;
}
