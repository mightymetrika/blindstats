import { describe, expect, it } from "vitest";
import { buildPlan, historyHref, historyOffsets, parseRoster, parseUnitIds } from "./workspace";
const arms=[{id:"A",ratio:"1"},{id:"B",ratio:"2"}];
const strata=[{id:"North",capacity:"11",counts:["4","7"]},{id:"South",capacity:"2",counts:["0","2"]}];
const status=strata.map(s=>({id:s.id,capacity:Number(s.capacity),assignedCount:0}));
describe("Randomization workspace inputs",()=>{
  it("builds explicit fixed counts and derives capacity from the counts",()=>{
    expect(buildPlan(arms,"complete",strata,"4").strata).toEqual([{id:"North",capacity:11,fixedCounts:[4,7]},{id:"South",capacity:2,fixedCounts:[0,2]}]);
  });
  it("builds independent probabilities without fixed counts",()=>{
    const p=buildPlan(arms,"independent",strata,"4");expect(p.method).toEqual({kind:"independent",ratio:[1,2]});expect(p.strata[0]).toEqual({id:"North",capacity:11});
  });
  it("supports fixed and variable permuted blocks",()=>{
    expect(buildPlan(arms,"permuted-block",strata,"6").method).toEqual({kind:"permuted-block",ratio:[1,2],blockSizes:[6]});
    expect(buildPlan(arms,"permuted-block",strata,"9, 6").method).toEqual({kind:"permuted-block",ratio:[1,2],blockSizes:[6,9]});
  });
  it("supports merged blocks with literal positive integer ratios",()=>expect(buildPlan(arms,"merged-block",strata,"4").method).toEqual({kind:"merged-block",ratio:[1,2]}));
  it("does not silently round an invalid ratio or accept an incompatible block size",()=>{
    expect(()=>buildPlan([{id:"A",ratio:"1.5"},arms[1]],"merged-block",strata,"4")).toThrow();
    expect(()=>buildPlan(arms,"permuted-block",strata,"4")).toThrow();
  });
  it("requires explicit recruitment capacity or fixed counts",()=>{
    expect(()=>buildPlan(arms,"merged-block",[{id:"All",capacity:"",counts:["",""]}],"4")).toThrow();
    expect(()=>buildPlan(arms,"complete",[{id:"All",capacity:"",counts:["",""]}],"4")).toThrow();
  });
  it("parses individual and batch rosters without reordering",()=>{
    expect(parseRoster("P1","North",status)).toEqual([{unitId:"P1",stratumId:"North"}]);
    expect(parseRoster("P3\tSouth\r\nP1\r\nP2\tNorth","North",status)).toEqual([{unitId:"P3",stratumId:"South"},{unitId:"P1",stratumId:"North"},{unitId:"P2",stratumId:"North"}]);
  });
  it("rejects duplicate units across strata and malformed rows",()=>{
    expect(()=>parseRoster("P1\tNorth\nP1\tSouth","North",status)).toThrow(/unique/);
    expect(()=>parseRoster("P1\tUnknown","North",status)).toThrow(/stratum/);
    expect(()=>parseRoster("P1\tNorth\tA","North",status)).toThrow(/tab/);
  });
  it("does not use stale capacity metadata to reject an idempotent retry",()=>expect(parseRoster("P1","North",[{id:"North",capacity:1,assignedCount:1}])).toEqual([{unitId:"P1",stratumId:"North"}]));
  it("rejects invalid disclosure selections",()=>{
    expect(parseUnitIds(" P2 \n\nP1\r\n")).toEqual(["P2","P1"]);
    expect(()=>parseUnitIds("P1\nP1")).toThrow(/unique/);
    expect(()=>parseUnitIds("A\tB")).toThrow(/control/);
    expect(()=>parseUnitIds("\n")).toThrow();
    expect(()=>parseUnitIds(Array.from({length:1001},(_,i)=>String(i)).join("\n"))).toThrow();
  });
  it("sanitizes history offsets and preserves independent pagination",()=>{
    expect(historyOffsets({assignments:"25",grants:"-1",revelations:["25"]})).toEqual({assignments:25,grants:0,revelations:0});
    expect(historyOffsets({assignments:"2147483648",grants:"abc"})).toEqual({assignments:0,grants:0,revelations:0});
    expect(historyHref({assignments:25,grants:0,revelations:50},"grants",25)).toBe("?assignments=25&grants=25&revelations=50");
  });
});
