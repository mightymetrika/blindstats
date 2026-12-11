import { authoringLabel } from "./authoring";
import { RECORDS } from "./structured-spec";
import { isStructured, entryLabel, allEntries, valueLabel, type Extra } from "./structured";
import {SECTIONS, STATUS_LABEL, type Protocol, type Workspace} from "./model";
// Plain Markdown with escaped text. Never emit raw HTML, links or Markdown directives from user input.
const safe=(value:string)=>value.replace(/[\\`*_{}\[\]()#+\-.!|<>~&]/g,"\\$&").replace(/\r?\n/g,"\n> ");
function contentMarkdown(content:Protocol,report=false):string {
  return SECTIONS.map(s=>{
    const section=content[s.key];
    const narrative=s.fields.filter(f=>section.fields[f.key]).map(f=>`**${f.label}**\n\n> ${safe(section.fields[f.key])}`);
    const lines=[`### ${s.label}`,STATUS_LABEL[section.status]];
    if(!report||s.key==="background")lines.push(...narrative);
    if(isStructured(section)){
      const extra=(e:Extra)=>`**${safe(e.label)}** (${e.type})\n\n> ${safe(typeof e.value==="boolean"?e.value?"Yes":"No":String(e.value))}`;
      if(!report&&section.notes)lines.push(`**Notes**\n\n> ${safe(section.notes)}`);
      for(const e of section.records){
        const spec=RECORDS[e.kind];
        lines.push(`#### ${report?safe(authoringLabel(content,e)):`${spec.label}: ${safe(entryLabel(e))}`}`,...Object.entries(spec.fields).filter(([k])=>Object.hasOwn(e.values,k)).map(([k,f])=>{
          const value=e.values[k];
          const display=report&&f.type==="account"?"Linked Study account recorded (identifier retained in JSON history)":report&&f.type==="refs"&&Array.isArray(value)?value.map(id=>{const target=allEntries(content).find(r=>r.id===id);return target?authoringLabel(content,target):"Unavailable reference";}).join(", "):valueLabel(content,f,value);
          return `**${f.label}**\n\n> ${safe(display)}`;
        }));
        if(e.notes)lines.push(`**Notes**\n\n> ${safe(e.notes)}`);
        lines.push(...e.extras.map(extra));
      }
      if(report&&section.notes)lines.push(`**Notes**\n\n> ${safe(section.notes)}`);
      lines.push(...section.extras.map(extra));
    }
    if(report&&s.key!=="background")lines.push(...narrative);
    return lines.join("\n\n");
  }).join("\n\n");
}
export function exportProtocol(workspace:Workspace,studyId:string,format:"md"|"json"):string {
  // Access roster is administrative metadata; it is not research history.
  const history={format:"blindstats-research-protocol",schema_version:2,study_id:studyId,study_name:workspace.study_name,exported_at:workspace.observed_at,working_draft:workspace.draft,committed_versions:workspace.versions,reported_events:workspace.events,viewer_authorized_live_observations:workspace.observations,notice:"Drafts are not commitments. Observations are viewer-specific, current platform records; they are not prospective plans or proof of compliance."};
  if(format==="json") return JSON.stringify(history,null,2)+"\n";
  const lines=["# Research protocol",`> ${safe(workspace.study_name)}`,`Study ID: ${studyId}`,`Exported: ${workspace.observed_at}`,history.notice];
  if(workspace.draft) lines.push("## Working draft — not a commitment",`Revision ${workspace.draft.revision}; based on version ${workspace.draft.base_version||"none"}; saved ${workspace.draft.updated_at}; actor ${workspace.draft.updated_by}`,contentMarkdown(workspace.draft.content));
  lines.push("## Committed versions");
  for(const v of workspace.versions) lines.push(`## Version ${v.version}`,`Committed ${v.committed_at}; actor ${v.committed_by}; preceding version ${v.base_version||"none"}`,`Amendment reason:\n\n> ${safe(v.reason||"Initial commitment")}`,contentMarkdown(v.content));
  lines.push("## Researcher-reported events");
  for(const e of workspace.events) lines.push(`### ${e.kind==="deviation"?"Deviation":"Milestone"}`,`> ${safe(e.title)}`,`Event ${e.id}; reported occurrence: ${e.occurred_on??"Unknown"}; recorded ${e.recorded_at}; actor ${e.recorded_by}; linked version ${e.version??"None"}`,`> ${safe(e.detail)}`);
  lines.push("## Viewer-authorized live platform observations");
  for(const o of workspace.observations) lines.push(`> ${safe(o.label)}`,`Occurred ${o.occurred_at}; source ${o.source}; reference ${o.reference}`);
  return lines.join("\n\n")+"\n";
}

// A selected saved snapshot, not live observations, other versions or the access roster.
export function exportReport(workspace:Workspace,studyId:string,selection:"draft"|number):string|null {
  const draft=selection==="draft"?workspace.draft:null;
  const version=typeof selection==="number"?workspace.versions.find(v=>v.version===selection):undefined;
  const content=draft?.content??version?.content;
  if(!content)return null;
  const provenance=draft?`Saved draft revision ${draft.revision} (not a commitment); saved ${draft.updated_at}`:`Committed version ${version!.version}; committed ${version!.committed_at}`;
  return ["# Research protocol",`> ${safe(workspace.study_name)}`,`Study ID: ${studyId}`,provenance,"Documentation of research intentions; not proof of prospective specification or compliance.",contentMarkdown(content,true).replace(/^### /gm,"## ").replace(/^#### /gm,"### ")].join("\n\n")+"\n";
}
