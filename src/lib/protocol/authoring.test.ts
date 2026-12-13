import {describe,it,expect} from "vitest";
import {emptyProtocol,SECTIONS,validateProtocol,type Workspace} from "./model";
import {upgradeProtocol,normalizeSection,structuredError,canonical,type Entry} from "./structured";
import {authoringLabel,authoringMembers,pendingTags,sectionCandidate,sectionError} from "./authoring";
import {exportReport,exportProtocol} from "./export";
const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const entry=(n:number,kind:string,name:string,values:Entry["values"]={}):Entry=>({id:id(n),kind,name,values,notes:"",extras:[]});
const draft=()=>upgradeProtocol(emptyProtocol());
describe("protocol authoring",()=>{
 it("permits saving one valid section without saving an incomplete unrelated section",()=>{
   const base=draft(),working=draft();working.background=normalizeSection({...working.background,fields:{rationale:"Reason"}});working.team=normalizeSection({...working.team,records:[entry(1,"member","")]});
   expect(structuredError(working,SECTIONS)).toContain("Research team");expect(sectionError(base,working,"background")).toBeNull();
   const candidate=sectionCandidate(base,working,"background");expect(candidate.team.records).toEqual([]);expect(validateProtocol(candidate)).toBe(true);expect(working.team.records).toHaveLength(1);
 });
 it("requires saved dependencies or a joint save, preserving referential integrity",()=>{
   const base=draft(),working=draft();working.collection=normalizeSection({...working.collection,records:[entry(1,"outcome","Bias")]});working.analysis=normalizeSection({...working.analysis,records:[entry(2,"analysis","Bias analysis",{outcomes:[id(1)]})]});
   expect(sectionError(base,working,"analysis")).toContain("A linked reference depends on unsaved changes in another section.");expect(sectionError(base,working,"analysis")).toContain("Save the related section first");expect(validateProtocol(working)).toBe(true);
   const saved=sectionCandidate(base,working,"collection");expect(sectionError(saved,working,"analysis")).toBeNull();
   const both=sectionCandidate(saved,working,"analysis");const removed={...both,collection:draft().collection};expect(sectionError(both,removed,"collection")).toContain("missing or incompatible entry");expect(sectionError(both,removed,"collection")).not.toContain("depends on unsaved changes");
 });
 it("supports multiple design components and checks links to the correct kind",()=>{
   const p=draft();p.design=normalizeSection({...p.design,records:[entry(1,"design","QED",{units:[id(3)],conditions:[id(4)]}),entry(2,"design","Single-group",{units:[id(3)],conditions:[id(5)]}),entry(3,"unit","Participant"),entry(4,"condition","Comparison"),entry(5,"condition","Intervention")]});
   p.analysis=normalizeSection({...p.analysis,records:[entry(6,"analysis","Reliable change",{designs:[id(2)],conditions:[id(5)]})]});expect(validateProtocol(p)).toBe(true);
   p.analysis.records[0].values.designs=[id(3)];expect(validateProtocol(p)).toBe(false);
 });
 it("uses readable labels and distinguishes duplicate names without changing IDs",()=>{
   const p=draft();p.team=normalizeSection({...p.team,records:[entry(1,"member","Analyst"),entry(2,"member","Analyst")]});const before=canonical(p);
   expect(authoringLabel(p,p.team.records[0])).toBe("Planned team member: Analyst (1)");expect(authoringLabel(p,p.team.records[1])).toBe("Planned team member: Analyst (2)");expect(canonical(p)).toBe(before);
 });
 it("tracks pending tags per section and ignores removed entries",()=>{
   const p=draft();p.team=normalizeSection({...p.team,records:[entry(1,"member","Analyst")]});const tags={[`${id(1)}:roles`]:"Analyst"};expect(pendingTags(tags,p,"team")).toBe(true);expect(pendingTags(tags,p,"design")).toBe(false);expect(pendingTags(tags,draft())).toBe(false);
 });
 it("uses roster labels only for authoring; reports remain snapshot-based",()=>{
   const p=draft();p.team=normalizeSection({...p.team,fields:{roles:"Researcher narrative"},records:[entry(1,"member","Analyst",{account:id(2),roles:["Statistician"]})]});
   const w:Workspace={draft:{revision:1,content:p,updated_at:"2026-12-11",updated_by:id(2),base_version:0},versions:[],events:[],observations:[],members:[],authoring_members:[{id:id(2),label:"PRIVATE LIVE LABEL"}],edit:true,admin:true,archived:false,study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-11"};
   expect(authoringMembers(w)[0].label).toBe("PRIVATE LIVE LABEL");const report=exportReport(w,"s","draft")!;expect(report).toContain("Statistician");expect(report.indexOf("Statistician")).toBeLessThan(report.indexOf("Researcher narrative"));expect(report).not.toContain("PRIVATE LIVE LABEL");expect(exportProtocol(w,"s","json")).not.toContain("PRIVATE LIVE LABEL");
 });
 it("preserves prior narrative and Notes when a different section is saved",()=>{
   const legacy=emptyProtocol();legacy.design.status="specified";legacy.design.fields.design="Existing narrative";const original=canonical(legacy);const base=upgradeProtocol(legacy);base.design.notes="Existing notes";
   const working={...base,background:normalizeSection({...base.background,fields:{rationale:"Reason"}})};
   const candidate=sectionCandidate(base,working,"background");expect(candidate.design.notes).toBe("Existing notes");expect(candidate.design.fields.design).toBe("Existing narrative");expect(canonical(legacy)).toBe(original);expect(validateProtocol(candidate)).toBe(true);
 });

});
