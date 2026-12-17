import { describe, expect, it } from "vitest";
import { collectionNames } from "./collection-names";

const raw = {unit:[" School ","School","school","Student"], occasion:["Baseline"],instrument:["Survey"]};
describe("Collection names for authoring",()=>{
  it("trims, deduplicates exact names and keeps distinct case",()=>{
    expect(collectionNames(raw)?.unit).toEqual({names:["School","school","Student"],limited:false});
  });
  it("does not truncate, normalize control characters or pass through empty names",()=>{
    expect(collectionNames({unit:[""," ","bad\n","a\u0085b","a\u2028b","x".repeat(81),"A"],
      occasion:["x".repeat(121)],instrument:["x".repeat(201)]})).toEqual({
      unit:{names:["A"],limited:false}, occasion:{names:[],limited:false},instrument:{names:[],limited:false}
    });
  });
  it("rejects mixed payloads, missing kinds and unexpected fields",()=>{
    for(const data of [null,[],{}, {...raw,unit:[{research_id:"private"}]}, {...raw,answers:[]},
      {...raw,occasion:null},{...raw,unit:Array(102).fill("a")}]) expect(collectionNames(data)).toBeUndefined();
  });
  it("uses the overflow signal without serializing the extra title",()=>{
    const result=collectionNames({...raw,instrument:Array.from({length:101},(_,i)=>String(i))});
    expect(result?.instrument.limited).toBe(true);
    expect(result?.instrument.names).toHaveLength(100);
    expect(result?.instrument.names).not.toContain("100");
  });
});
