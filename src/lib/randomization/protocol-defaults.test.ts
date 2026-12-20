import { describe, expect, it } from "vitest";
import { mapProtocolRandomization, ordinaryPlanEditorInitial } from "./protocol-defaults";
import { buildPlan } from "./workspace";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const destinations = [{id:id(2),kind:"condition",name:"Control"},{id:id(3),kind:"condition",name:"Treatment"}];
const strata = [{id:id(4),name:"North",capacity:12,allocation:"Treatment=8; Control=4"},{id:id(5),name:"South",capacity:6,allocation:"Control=2; Treatment=4"}];
function fixture(patch: Record<string,unknown> = {}, source: unknown = {kind:"draft",revision:3,baseVersion:1}) {
  return {source,assignment:{id:id(1),method:["Independent randomization","Stratified"],ratio:"Treatment=2; Control=1",hasOtherDestinations:false,destinations,strata,...patch}};
}
const build = (input: ReturnType<typeof fixture>) => {const f=mapProtocolRandomization(input)!.form;return buildPlan(f.arms,f.method,f.strata,f.blocks);};
describe("Protocol randomization initialization",()=>{
  it("retains exact ordinary defaults for absent or empty compatible information",()=>{
    expect(ordinaryPlanEditorInitial()).toEqual({method:"merged-block",arms:[{id:"A",ratio:"1"},{id:"B",ratio:"1"}],strata:[{id:"All",capacity:"",counts:["",""]}],blocks:"4"});
    expect(mapProtocolRandomization(null)).toBeNull();
    expect(mapProtocolRandomization(fixture({method:null,destinations:[],strata:[],ratio:null}))).toBeNull();
  });
  it("maps named ratio by linked identity, not declaration order; validates with the existing engine",()=>{
    const result=mapProtocolRandomization(fixture())!;
    expect(result.source).toEqual({kind:"draft",revision:3,baseVersion:1});
    expect(result.assignmentId).toBe(id(1));
    expect(result.mapped).toEqual({method:"independent",armIds:["Control","Treatment"],ratio:[1,2],strata:[{id:"North",capacity:12},{id:"South",capacity:6}]});
    expect(build(fixture()).method).toEqual({kind:"independent",ratio:[1,2]});
    expect(build(fixture({destinations:[...destinations].reverse()})).method).toEqual({kind:"independent",ratio:[2,1]});
  });
  it.each(["2:1","Treatment=2; Other=1","Treatment=2; Treatment=1","Treatment=0; Control=1","Treatment=10000; Control=1","2.5:2.5","1:1:1"])("does not attribute ambiguous or invalid ratio %s",ratio=>{
    const result=mapProtocolRandomization(fixture({ratio}))!;
    expect(result.mapped.ratio).toBeUndefined();expect(result.form.arms.map(a=>a.ratio)).toEqual(["1","1"]);
  });
  it("recognizes literal equal ratios, including unreduced merged-block ratios",()=>{
    const result=mapProtocolRandomization(fixture({method:["merged-block"],ratio:"2:2"}))!;
    expect(result.mapped.ratio).toEqual([2,2]);expect(build(fixture({method:["merged-block"],ratio:"2:2"})).method).toEqual({kind:"merged-block",ratio:[2,2]});
  });
  it.each([{tags:["random"]},{tags:["simple randomization"]},{tags:["complete","independent"]},{tags:["purposive assignment"]},{tags:["independent","minimization"]}])("does not guess an explicit unsupported procedure $tags",({tags})=>{
    expect(mapProtocolRandomization(fixture({method:tags}))).toBeNull();
  });
  it("does not turn stratification into a method or infer a method from counts",()=>{
    const result=mapProtocolRandomization(fixture({method:["stratified randomization"]}))!;
    expect(result.mapped.method).toBeUndefined();expect(result.form.method).toBe("merged-block");expect(result.form.strata[0].counts).toEqual(["",""]);
  });
  it("accepts explicitly named fixed counts, not ratios and capacities as inferred fixed counts",()=>{
    const result=mapProtocolRandomization(fixture({method:["complete randomization"]}))!;
    expect(result.mapped.ratio).toBeUndefined();expect(result.form.strata[0].counts).toEqual(["4","8"]);
    expect(build(fixture({method:["complete"]})).strata[0]).toEqual({id:"North",capacity:12,fixedCounts:[4,8]});
    const incomplete=mapProtocolRandomization(fixture({method:["complete"],strata:[{...strata[0],allocation:null},{...strata[1],allocation:"Treatment=3; Control=2"}]}))!;
    expect(incomplete.form.strata.map(s=>s.counts)).toEqual([["",""],["",""]]);
  });
  it("uses the ordinary block value when legal, otherwise requires an explicit size",()=>{
    expect(mapProtocolRandomization(fixture({method:["permuted-block"],ratio:"1:1"}))!.form.blocks).toBe("4");
    const f=mapProtocolRandomization(fixture({method:["permuted-block"]}))!.form;
    expect(f.blocks).toBe("");expect(()=>buildPlan(f.arms,f.method,f.strata,f.blocks)).toThrow();
    expect(buildPlan(f.arms,f.method,f.strata,"6").method).toEqual({kind:"permuted-block",ratio:[1,2],blockSizes:[6]});
  });
  it("maps partial fields and leaves unresolved groups ordinary",()=>{
    const result=mapProtocolRandomization(fixture({destinations:[destinations[0]],strata:[{...strata[0],capacity:12.5},{...strata[1],capacity:6}]}))!;
    expect(result.mapped.armIds).toBeUndefined();expect(result.mapped.ratio).toBeUndefined();
    expect(result.form.strata.map(s=>s.capacity)).toEqual(["","6"]);
    expect(result.form.arms).toEqual(ordinaryPlanEditorInitial().arms);
  });
  it("rejects duplicate, invalid, excessive, or incomplete destination groups",()=>{
    for(const patch of [{destinations:[destinations[0],{...destinations[1],name:"Control"}]},{destinations:[destinations[0],{...destinations[1],name:"x".repeat(129)}]},{hasOtherDestinations:true},{destinations:Array.from({length:33},(_,i)=>({id:id(i+100),kind:"condition",name:`Arm ${i}`}))}]) {
      const result=mapProtocolRandomization(fixture(patch))!;expect(result.mapped.armIds).toBeUndefined();expect(result.form.arms).toEqual(ordinaryPlanEditorInitial().arms);
    }
  });
  it("accepts authored member destination labels but not member account identifiers or email labels",()=>{
    const members=[{id:id(9),kind:"member",name:"Collector A",account:"private"},{id:id(10),kind:"member",name:"Collector B"}];
    const result=mapProtocolRandomization(fixture({destinations:members,ratio:"1:1"}))!;
    expect(result.mapped.armIds).toEqual(["Collector A","Collector B"]);expect(JSON.stringify(result)).not.toContain("private");
    for(const name of ["collector@example.invalid",id(11)]) expect(mapProtocolRandomization(fixture({destinations:[members[0],{...members[1],name}]}))!.mapped.armIds).toBeUndefined();
  });
  it("does not import a partial set of ambiguous stratum identifiers",()=>{
    expect(mapProtocolRandomization(fixture({strata:[strata[0],{...strata[1],name:"North"}]}))!.mapped.strata).toBeUndefined();
  });
  it("drops capacities that together exceed operational limits",()=>{
    const result=mapProtocolRandomization(fixture({strata:strata.map(s=>({...s,capacity:60000}))}))!;
    expect(result.form.strata.map(s=>s.capacity)).toEqual(["",""]);
    expect(result.mapped.strata).toEqual([{id:"North"},{id:"South"}]);
  });
  it("does not introduce impossible padded block work",()=>{
    const rows=Array.from({length:100},(_,i)=>({id:id(100+i),name:`Stratum ${i}`,capacity:1}));
    expect(mapProtocolRandomization(fixture({method:["merged-block"],ratio:"Control=5000; Treatment=5000",strata:rows}))).toBeNull();
  });
  it("keeps committed and draft provenance separate and rejects invalid source identity",()=>{
    expect(mapProtocolRandomization(fixture({}, {kind:"committed",version:2}))!.source).toEqual({kind:"committed",version:2});
    expect(mapProtocolRandomization(fixture({}, {kind:"draft",revision:0,baseVersion:0}))).toBeNull();
    expect(mapProtocolRandomization(fixture({}, {kind:"committed",version:0}))).toBeNull();
  });
});

it("keeps generic random assignment with two conditions and two members unresolved", () => {
  const mixed = [...destinations, ...[6,7].map(n => ({id:id(n),kind:"member",name:"Member "+n}))];
  expect(mapProtocolRandomization(fixture({method:["Random assignment"],destinations:mixed,strata:[],ratio:null}))).toBeNull();
});
