import { categories, itemId, safeLink } from "./model";

export const publicationCategories = {...categories, receipt: "Research receipt", analysis_lock: "Analysis registration", dataset: "Dataset"} as const;
export type PublicationCategory = keyof typeof publicationCategories;
export type ProjectContent = {title:string; description:string; external_url:string|null};
export type PublicPublication = ProjectContent & {public_id:string; version:number; category:PublicationCategory; contributors:{username:string;public_name:string;role:string}[]};
export type PublicProject = ProjectContent & {slug:string; publications:PublicPublication[]};
export type PublicContribution = Omit<PublicPublication,"contributors"> & {project_slug:string;project_title:string;role:string};
export type Attribution = Omit<PublicContribution,"project_slug"> & {id:string;project_slug:string|null;consent:boolean;include_on_profile:boolean;status:PublicationStatus;release_at:string;project_public:boolean;released:boolean};
export type PublicationStatus = "pending"|"approved"|"rejected"|"withdrawn"|"revoked"|"superseded";
export type Member = {id:string;name:string;manager:boolean;email?:string|null};
export type ContributorTag = {user_id:string;role:string};
export type StudyTeam = {can_add:boolean;members:Member[]};
export type Submission = ProjectContent & {id:string;category:PublicationCategory;version:number;status:PublicationStatus;release_at:string|null;own:boolean;submitter:string|null;proposed_attribution:string;suggested_tags?:ContributorTag[];tags:{user_id:string;role:string;consent:boolean;include_on_profile:boolean}[]};
export type Workspace = {can_manage:boolean;can_delegate:boolean;lifecycle:"active"|"archived";project:(ProjectContent & {slug:string;is_public:boolean})|{slug:string|null;is_public:boolean}|null;members:Member[];publications:Submission[]};
export function validProjectSlug(value:string) {return /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(value)&&!["admin","api","new","edit","settings","blindstats"].includes(value);}
function field(form:FormData,key:string,max:number,required=false) {
  const value=form.get(key);
  if(typeof value!=="string"||value.trim().length>max||(required&&!value.trim())) throw new Error(`Check ${key.replaceAll("_"," ")}.`);
  return value.trim();
}
function external(form:FormData) {
  const url=field(form,"external_url",500);
  if(url&&!safeLink(url)) throw new Error("Use a valid HTTPS link without credentials.");
  return url||null;
}
function acknowledged(form:FormData) {
  if(form.get("ack")!=="on") throw new Error("Confirm that you are authorized to share this material.");
  return true;
}
export function studyId(form:FormData){return itemId(form.get("study_id"));}
export function projectInput(form:FormData){
  return {p_study_id:studyId(form),p_title:field(form,"title",200,true),p_description:field(form,"description",2000),p_external_url:external(form),p_is_public:form.get("is_public")==="on",p_ack:acknowledged(form)};
}
export function submissionInput(form:FormData){
  const category=field(form,"category",30,true), replaces=form.get("replaces_id");
  if(!Object.hasOwn(publicationCategories,category)) throw new Error("Choose a publication category.");
  return {p_study_id:studyId(form),p_replaces_id:replaces?itemId(replaces):null,p_title:field(form,"title",200,true),p_category:category,p_description:field(form,"description",2000),p_external_url:external(form),p_ack:acknowledged(form),p_suggested_tags:contributorTags(form)};
}
export function releaseTime(value:FormDataEntryValue|null){
  if(value===null||value==="") return null;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Enter a release date and time in UTC.");
  const date=new Date(value+":00Z");
  if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,16)!==value) throw new Error("Invalid release date.");
  return date.toISOString();
}
export function contributorTags(form:FormData):ContributorTag[]{
  const tags:ContributorTag[]=[];
  for(const [key,value] of form.entries()) {
    if(!key.startsWith("role_")) continue;
    if(typeof value!=="string"||value.trim().length>100) throw new Error("Check the contributor role.");
    if(value.trim()) tags.push({user_id:itemId(key.slice(5)),role:value.trim()});
  }
  if(tags.length>50||new Set(tags.map(t=>t.user_id)).size!==tags.length) throw new Error("Select up to 50 distinct contributors.");
  return tags;
}
export function decisionInput(form:FormData){
  const decision=field(form,"decision",20,true);
  if(!["approve","reject","withdraw","revoke"].includes(decision)) throw new Error("Invalid decision.");
  const tags=decision==="approve"?contributorTags(form):[];
  return {p_study_id:studyId(form),p_id:itemId(form.get("id")),p_decision:decision,p_release_at:decision==="approve"?releaseTime(form.get("release_at")):null,p_tags:tags,p_ack:decision==="approve"?acknowledged(form):false};
}
export function attributionInput(form:FormData){
  const consent=form.get("consent")==="on", include=form.get("include")==="on";
  if(include&&!consent) throw new Error("Accept public attribution before including this item on your profile.");
  return {p_id:itemId(form.get("id")),p_consent:consent,p_include:include};
}
export function previewContributions(attributions:Attribution[]):PublicContribution[]{
  return attributions.flatMap(a=>a.project_slug&&a.project_public&&a.status==="approved"&&a.released&&a.consent&&a.include_on_profile?[{project_slug:a.project_slug,project_title:a.project_title,public_id:a.public_id,version:a.version,title:a.title,category:a.category,description:a.description,external_url:a.external_url,role:a.role}]:[]);
}
