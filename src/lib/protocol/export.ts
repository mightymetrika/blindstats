import {SECTIONS, STATUS_LABEL, type Protocol, type Workspace} from "./model";
// Plain Markdown with escaped text. Never emit raw HTML, links or Markdown directives from user input.
const safe=(value:string)=>value.replace(/[\\`*_{}\[\]()#+\-.!|<>~&]/g,"\\$&").replace(/\r?\n/g,"\n> ");
function contentMarkdown(content:Protocol):string {
  return SECTIONS.map(s=>{
    const section=content[s.key];
    return [`### ${s.label}`,STATUS_LABEL[section.status],...s.fields.filter(f=>section.fields[f.key]).map(f=>`**${f.label}**\n\n> ${safe(section.fields[f.key])}`)].join("\n\n");
  }).join("\n\n");
}
export function exportProtocol(workspace:Workspace,studyId:string,format:"md"|"json"):string {
  // Access roster is administrative metadata; it is not research history.
  const history={format:"blindstats-research-protocol",schema_version:1,study_id:studyId,study_name:workspace.study_name,exported_at:workspace.observed_at,working_draft:workspace.draft,committed_versions:workspace.versions,reported_events:workspace.events,viewer_authorized_live_observations:workspace.observations,notice:"Drafts are not commitments. Observations are viewer-specific, current platform records; they are not prospective plans or proof of compliance."};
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
