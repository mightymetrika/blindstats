import { structuredError } from "./structured";
export const SECTIONS = [
  {
    "key": "background",
    "label": "Background and rationale",
    "fields": [
      {
        "key": "rationale",
        "label": "Background and rationale"
      }
    ]
  },
  {
    "key": "questions",
    "label": "Research questions and hypotheses",
    "fields": [
      {
        "key": "questions",
        "label": "Research questions"
      },
      {
        "key": "hypotheses",
        "label": "Hypotheses"
      }
    ]
  },
  {
    "key": "design",
    "label": "Study design",
    "fields": [
      {
        "key": "design",
        "label": "Design and rationale"
      }
    ]
  },
  {
    "key": "population",
    "label": "Population and recruitment",
    "fields": [
      {
        "key": "population",
        "label": "Population and eligibility"
      },
      {
        "key": "recruitment",
        "label": "Recruitment"
      },
      {
        "key": "sample",
        "label": "Sample size and rationale"
      }
    ]
  },
  {
    "key": "team",
    "label": "Research team",
    "fields": [
      {
        "key": "roles",
        "label": "Planned team, roles and responsibilities"
      }
    ]
  },
  {
    "key": "assignment",
    "label": "Assignment plan",
    "fields": [
      {
        "key": "plan",
        "label": "Assignment purpose, units, method and procedures"
      }
    ]
  },
  {
    "key": "collection",
    "label": "Data collection plan",
    "fields": [
      {
        "key": "outcomes",
        "label": "Outcomes or other research measures"
      },
      {
        "key": "instruments",
        "label": "Instruments and scoring"
      },
      {
        "key": "occasions",
        "label": "Assessment occasions and procedures"
      }
    ]
  },
  {
    "key": "blinding",
    "label": "Blinding and concealment",
    "fields": [
      {
        "key": "strategy",
        "label": "Protections and responsibilities"
      }
    ]
  },
  {
    "key": "analysis",
    "label": "Analysis plan",
    "fields": [
      {
        "key": "approach",
        "label": "Analysis approach, models and estimands"
      },
      {
        "key": "decisions",
        "label": "Analysis populations, missing data and decision rules"
      }
    ]
  },
  {
    "key": "ethics",
    "label": "Ethics and governance",
    "fields": [
      {
        "key": "governance",
        "label": "Ethics status, references and governance"
      }
    ]
  },
  {
    "key": "reporting",
    "label": "Dissemination and reporting",
    "fields": [
      {
        "key": "reporting",
        "label": "Intended outputs and reporting"
      }
    ]
  }
] as const;
export type SectionStatus = "unspecified" | "specified" | "not_applicable";
export type Section = { status: SectionStatus; fields: Record<string,string> };
export type Protocol = Record<string,Section>;
export const STATUS_LABEL: Record<SectionStatus,string> = {unspecified:"Unspecified",specified:"Documented",not_applicable:"Not applicable"};
export const MAX_FIELD_LENGTH = 4000;
export function emptyProtocol(): Protocol {
  return Object.fromEntries(SECTIONS.map(s=>[s.key,{status:"unspecified",fields:Object.fromEntries(s.fields.map(f=>[f.key,""]))}]));
}
export function protocolAccess(caps: ReadonlySet<string>) {
  const isolated = ["analysis.lock","unblinding.request","unblinded.receive"].some(c=>caps.has(c)) && !["blinding.configure","blinding.create","unblinding.authorize"].every(c=>caps.has(c));
  const admin = !isolated && ["study.manage","membership.manage","capability.manage"].every(c=>caps.has(c));
  const edit = !isolated && (admin || caps.has("protocol.edit"));
  return {admin,edit,view:edit || (!isolated && caps.has("protocol.view"))};
}
export function addressedCount(content: Protocol) {return SECTIONS.filter(s=>content[s.key].status!=="unspecified").length;}
export function validateProtocol(content: unknown): content is Protocol {
  if(content && typeof content==="object" && Object.values(content).some(s=>s&&typeof s==="object"&&Object.hasOwn(s,"records"))) return structuredError(content,SECTIONS)===null;
  if (!content || typeof content!=="object" || Array.isArray(content)) return false;
  const c=content as Protocol;
  if(Object.keys(c).length!==SECTIONS.length || new TextEncoder().encode(JSON.stringify(c)).length>32768) return false;
  return SECTIONS.every(s=>{
    const v=c[s.key];
    if(!v || Object.keys(v).length!==2 || !Object.hasOwn(STATUS_LABEL,v.status) || !v.fields || typeof v.fields!=="object" || Object.keys(v.fields).length!==s.fields.length) return false;
    return s.fields.every(f=>typeof v.fields[f.key]==="string" && v.fields[f.key].length<=MAX_FIELD_LENGTH) && (v.status==="specified" ? s.fields.some(f=>v.fields[f.key].trim()!=="") : s.fields.every(f=>v.fields[f.key]===""));
  });
}
export type Draft = {revision:number; content:Protocol; updated_at:string; updated_by:string; base_version:number};
export type Version = {version:number; content:Protocol; committed_at:string; committed_by:string; reason:string; schema_version:number; base_version:number};
export type Event = {id:string; kind:"deviation"|"milestone"; title:string; detail:string; occurred_on:string|null; recorded_at:string; recorded_by:string; version:number|null};
export type Observation = {kind:string; label:string; occurred_at:string; source:string; reference:string};
export type Member = {id:string; name:string; access:"administrator"|"editor"|"reader"|"none"|"restricted"};
export type AuthoringMember = {id:string;label:string};
export type Workspace = {authoring_members?:AuthoringMember[];draft:Draft|null; versions:Version[]; events:Event[]; observations:Observation[]; members:Member[]; admin:boolean; edit:boolean; archived:boolean; study_name:string; protection:string; observed_at:string};
export function timingNote(version: Version, observations: Observation[]): string | null {
  const first = observations.find(o=>o.kind==="first_response");
  if(version.content.analysis.status==="specified" && first && Date.parse(version.committed_at)>Date.parse(first.occurred_at)) return "This version was committed after the first response recorded in BlindStats. Data access and external collection timing are not established.";
  return null;
}
