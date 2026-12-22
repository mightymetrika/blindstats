import { SECTIONS, type Protocol, type Workspace } from "./model";
import { allEntries, canonical, isStructured, structuredError, type Entry, type StructuredProtocol } from "./structured";
import { RECORDS } from "./structured-spec";

// Use names, not opaque UUID fragments. Numbered duplicates are display-only.
export function authoringLabel(content:Protocol,entry:Entry):string {
  const kind=RECORDS[entry.kind]?.label??entry.kind;
  const name=entry.name.trim();
  const peers=allEntries(content).filter(e=>e.kind===entry.kind&&(!name||e.name.trim()===name));
  const index=peers.findIndex(e=>e.id===entry.id)+1;
  return name?`${kind}: ${name}${peers.length>1?` (${index})`:""}`:`${kind} (${index||1})`;
}
export function authoringMembers(workspace:Workspace){
  const rows=workspace.authoring_members??workspace.observations.filter(o=>o.kind==="team_member").map(o=>({id:o.reference,label:workspace.members.find(m=>m.id===o.reference)?.name??o.label.replace(/ — current membership added$/,"")}));
  const labels=rows.map(m=>/^Study member(?: [0-9a-f]{8})?$/.test(m.label)?"Study member":m.label);
  return rows.map((m,i)=>({...m,label:labels.filter(l=>l===labels[i]).length>1?`${labels[i]} (${labels.slice(0,i+1).filter(l=>l===labels[i]).length})`:labels[i]}));
}
export function sectionCandidate(saved:StructuredProtocol,working:StructuredProtocol,key:string):StructuredProtocol {
  return {...saved,[key]:working[key]};
}
export function sectionDirty(saved:StructuredProtocol,working:StructuredProtocol,key:string){return canonical(saved[key])!==canonical(working[key]);}
// Tag input is intentionally transient until explicitly added. It must not disappear silently on Save.
export type TagDrafts=Record<string,string>;
export function pendingTags(tags:TagDrafts,content:Protocol,section?:string){
  const ids=new Set(Object.entries(content).filter(([key])=>!section||key===section).flatMap(([,s])=>isStructured(s)?s.records.map(e=>e.id):[]));
  return Object.entries(tags).some(([key,v])=>v.trim()&&ids.has(key.split(":")[0]));
}
export function sectionError(saved:StructuredProtocol,working:StructuredProtocol,key:string):string|null {
  const candidate=sectionCandidate(saved,working,key);
  const issue=structuredError(candidate,SECTIONS);
  if(!issue)return null;
  const workingIssue=structuredError(working,SECTIONS);
  if(issue.includes("reference points")&&!workingIssue)return "A linked reference depends on unsaved changes in another section. Save the related section first, or use Save draft to save linked changes together.";
  if(issue.includes("reference points")&&workingIssue?.includes("reference points"))return issue;
  if(issue.includes("reference points")||!workingIssue)return `${issue} Save the related section first, or use Save draft to save linked changes together.`;
  return issue;
}
