import {describe,it,expect} from "vitest";
import {emptyProtocol,SECTIONS,validateProtocol,type Workspace} from "./model";
import {upgradeProtocol,normalizeSection,structuredError,canonical,type Entry,type StructuredProtocol} from "./structured";
import {exportReport,exportProtocol} from "./export";
const id=(n:number)=>`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const entry=(n:number,kind:string,name:string,values:Entry["values"]={}):Entry=>({id:id(n),kind,name,values,notes:"",extras:[]});
function add(p:StructuredProtocol,section:string,e:Entry){p[section]=normalizeSection({...p[section],records:[...p[section].records,e]});}
function fixture(design:string){
 const p=upgradeProtocol(emptyProtocol());
 add(p,"design",entry(1,"design",design,{classification:[design]}));
 add(p,"design",entry(2,"unit","Participant"));
 add(p,"team",entry(3,"member","Data collector",{roles:["Outcome assessor"]}));
 add(p,"questions",entry(4,"question","Change in symptoms",{question:"How do symptoms change?"}));
 add(p,"collection",entry(5,"outcome","Symptom severity",{priority:"Primary",units:[id(2)]}));
 add(p,"collection",entry(6,"instrument","PCL-5"));
 add(p,"collection",entry(7,"occasion","Baseline"));
 add(p,"collection",entry(8,"measurement","Baseline assessment",{outcomes:[id(5)],instruments:[id(6)],occasions:[id(7)]}));
 add(p,"analysis",entry(9,"analysis","Primary analysis",{questions:[id(4)],outcomes:[id(5)],method:["Descriptive"]}));
 add(p,"assignment",entry(10,"assignment","Collector allocation",{units:[id(2)],destinations:[id(3)],method:["Random assignment"]}));
 if(design==="Cluster RCT"){
   add(p,"design",entry(20,"unit","School"));p.design.records.find(e=>e.kind==="unit")!.values.parent=[id(20)];
   add(p,"design",entry(21,"condition","Intervention"));add(p,"design",entry(22,"condition","Control"));
   add(p,"assignment",entry(23,"assignment","Treatment allocation",{units:[id(20)],destinations:[id(21),id(22)],ratio:"1:1"}));
   add(p,"assignment",entry(24,"stratum","Urban schools",{plans:[id(23)],capacity:20}));
 }else if(design==="Regression discontinuity"){
   add(p,"collection",entry(25,"variable","Running score",{classification:["Assignment variable"]}));
   p.analysis.records[0].values.variables=[id(25)];p.analysis.records[0].values.method=["Local linear regression"];
 }else if(design==="Single-case design"){
   add(p,"design",entry(26,"phase","Intervention phase"));add(p,"collection",entry(27,"occasion","Repeated daily measure",{phases:[id(26)]}));
   p.collection.records[3].values.occasions=[id(7),id(27)];
 }
 p.assignment.notes="Collector unavailable on Fridays";p.assignment.extras=[{id:id(11),label:"Maximum daily assessments",type:"number",value:8}];
 return p;
}
describe("structured protocol v2",()=>{
 it.each(["Cluster RCT","Regression discontinuity","Single-group feasibility","Single-case design"])("supports %s without requiring a design-specific workflow",design=>expect(validateProtocol(fixture(design))).toBe(true));
 it("upgrades working content without mutating v1",()=>{const p=emptyProtocol();p.team.status="specified";p.team.fields.roles="Narrative";const before=canonical(p);const upgraded=upgradeProtocol(p);expect(upgraded.team.fields.roles).toBe("Narrative");expect(upgraded.team.records).toEqual([]);expect(canonical(p)).toBe(before);expect(validateProtocol(upgraded)).toBe(true);});
 it("keeps names mutable but checks target identity and kind",()=>{const p=fixture("Single group");p.collection.records[0].name="PTSD symptoms";expect(validateProtocol(p)).toBe(true);p.analysis.records[0].values.outcomes=[id(3)];expect(structuredError(p,SECTIONS)).toContain("reference");p.analysis.records[0].values.outcomes=[id(99)];expect(validateProtocol(p)).toBe(false);});
 it("rejects duplicated IDs, hidden content, false types and invalid dates",()=>{const p=fixture("Other");p.assignment.extras[0].id=id(1);expect(validateProtocol(p)).toBe(false);p.assignment.extras[0].id=id(11);p.assignment.extras[0].value="8";expect(validateProtocol(p)).toBe(false);p.assignment.extras[0].value=8;p.assignment.status="not_applicable";expect(validateProtocol(p)).toBe(false);p.assignment.status="specified";p.assignment.extras[0].type="date";p.assignment.extras[0].value="2026-02-30";expect(validateProtocol(p)).toBe(false);});
 it("preserves false and numeric zero custom values",()=>{const p=fixture("Other");p.assignment.extras.push({id:id(12),label:"Flag",type:"boolean",value:false},{id:id(13),label:"Zero",type:"number",value:0});expect(validateProtocol(p)).toBe(true);});
 it("rejects empty records and invalid sample size",()=>{const p=fixture("Other");add(p,"population",entry(15,"sample","Target",{target:0}));expect(validateProtocol(p)).toBe(false);p.population.records[0].values.target=10;expect(validateProtocol(p)).toBe(true);add(p,"population",entry(16,"sample",""));expect(validateProtocol(p)).toBe(false);});
 it("renders selected report with resolved links, notes and extra fields but no live evidence",()=>{const p=fixture("Single group");const w:Workspace={draft:{revision:2,content:p,updated_at:"2026-12-11",updated_by:"actor",base_version:0},versions:[],events:[],observations:[{kind:"first_response",label:"PRIVATE LIVE OBSERVATION",reference:"x",source:"collection",occurred_at:"2026-12-11"}],members:[],admin:true,edit:true,archived:false,study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-11"};const report=exportReport(w,"s","draft")!;expect(report).toContain("Symptom severity");expect(report).toContain("Collector unavailable on Fridays");expect(report).toContain("Maximum daily assessments");expect(report).not.toContain("PRIVATE LIVE OBSERVATION");expect(exportReport(w,"s",1)).toBeNull();expect(exportProtocol(w,"s","md")).toContain("PRIVATE LIVE OBSERVATION");});
});
