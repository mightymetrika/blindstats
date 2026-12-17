import {expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {emptyProtocol,validateProtocol,type Workspace} from "./model";
import {upgradeProtocol,type Entry} from "./structured";
import {exportReport} from "./export";
import {durationFields} from "./phase-duration";
function plan(values: Entry["values"]){
 const p=upgradeProtocol(emptyProtocol());
 p.design.status="specified";
 p.design.records.push({id:"11111111-1111-4111-8111-111111111111",kind:"phase",name:"Observation",notes:"",extras:[],values});
 return p;
}
const range={durationMode:"Range",durationUnit:"Weeks",minimum:2,maximum:6};
const valid:Entry["values"][]=[
 {description:"Event driven"},range,{...range,plannedDefault:2},{...range,plannedDefault:6},
 {durationMode:"Fixed",durationUnit:"Hours",duration:0.5},
 {durationMode:"Minimum only",durationUnit:"Months",minimum:1},
 {durationMode:"Maximum only",durationUnit:"Minutes",maximum:45,plannedDefault:30}
];
const invalid:Entry["values"][]=[
 {minimum:1},{...range,durationUnit:""},{...range,durationUnit:"unknown"},
 {...range,minimum:"2"},{...range,minimum:0},{...range,maximum:-2},
 {...range,maximum:1},{...range,plannedDefault:7},{...range,plannedDefault:1},
 {...range,duration:2},{...range,durationMode:"Minimum only"},
 {durationMode:"Fixed",durationUnit:"Days"},{...range,minimum:Infinity}
];
it.each(valid)("accepts phase %j",v=>{expect(validateProtocol(plan(v))).toBe(true)});
it.each(invalid)("rejects phase %j",v=>{expect(validateProtocol(plan(v))).toBe(false)});
it("keeps narrative and units in reports without inventing defaults",()=>{
 const p=plan({...range,description:"Decision criteria"});
 const w={draft:{content:p,revision:1},versions:[],study_name:"Synthetic",events:[]} as unknown as Workspace;
 const report=exportReport(w,"s","draft");
 for(const label of ["Minimum duration","Maximum duration","Weeks","Decision criteria"]) expect(report).toContain(label);
 expect(report).not.toContain("Planned default");
});
it("matches the SQL validator field contract",()=>{
 const sql=readFileSync("supabase/migrations/20261217170000_protocol_phase_durations.sql","utf8");
 const specs=JSON.parse(sql.split("specs constant jsonb := '")[1].split("'::jsonb")[0]);
 expect(specs.phase.fields).toEqual({...durationFields,description:{type:"text",label:"Timing or description"}});
});
