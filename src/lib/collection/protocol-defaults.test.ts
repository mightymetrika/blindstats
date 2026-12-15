import { describe, expect, it } from "vitest";
import { collectionProtocolDefaults, singleRecommendation } from "./protocol-defaults";
import { emptyProtocol } from "../protocol/model";
import { normalizeSection, upgradeProtocol, type Entry } from "../protocol/structured";

const entry = (n: number, kind: string, name: string): Entry => ({ id: `11111111-1111-4111-8111-${String(n).padStart(12,"0")}`, kind, name, notes: "PRIVATE NOTE", values: {}, extras: [] });
function content() {
  const p = upgradeProtocol(emptyProtocol());
  p.design = normalizeSection({ ...p.design, records: [entry(1,"unit","Participant"), entry(2,"design","Single group")] });
  p.collection = normalizeSection({ ...p.collection, records: [entry(3,"instrument","Outcome"), entry(4,"occasion","Baseline"), entry(5,"measurement","PRIVATE PLAN")] });
  return p;
}
const workspace = (draft: unknown, versions: unknown[] = []) => ({ admin: true, archived: false, draft, versions, members: ["PRIVATE MEMBER"], events: ["PRIVATE EVENT"] });
const working = (p: unknown, base_version = 0) => ({ revision: 7, base_version, content: p });

describe("Collection Protocol recommendations", () => {
  it("projects only explicitly named compatible records and does not mutate saved content", () => {
    const p = content(); const before = JSON.stringify(p);
    const result = collectionProtocolDefaults(workspace(working(p)));
    expect(result).toEqual({ source: {kind:"draft",revision:7,baseVersion:0}, unitTypes:["Participant"], occasionLabels:["Baseline"], instrumentTitles:["Outcome"] });
    expect(JSON.stringify(p)).toBe(before);
    expect(JSON.stringify(result)).not.toContain("PRIVATE");
  });
  it("classifies an unchanged saved draft by its base committed version, ignoring object key order", () => {
    const p = content(); const reordered = Object.fromEntries(Object.entries(p).reverse());
    expect(collectionProtocolDefaults(workspace(working(reordered, 2), [{version:2,content:p}]))?.source).toEqual({kind:"committed",version:2});
  });
  it("uses changed draft alone without recovering removed records from a committed version", () => {
    const p = content(); const changed = structuredClone(p);
    changed.collection = normalizeSection({...changed.collection,records:[]});
    const result = collectionProtocolDefaults(workspace(working(changed, 1), [{version:1,content:p}]));
    expect(result).toEqual({source:{kind:"draft",revision:7,baseVersion:1},unitTypes:["Participant"],occasionLabels:[],instrumentTitles:[]});
  });
  it("selects the highest committed version if there is no draft", () => {
    const p = content(); const later = structuredClone(p); later.design.records[0].name = "School";
    expect(collectionProtocolDefaults(workspace(null, [{version:2,content:p},{version:3,content:later},{version:1,content:p}]))).toMatchObject({source:{kind:"committed",version:3},unitTypes:["School"]});
  });
  it("trims, deduplicates, respects case and order, and rejects incompatible labels without truncating", () => {
    const p = content();
    p.design.records.push(entry(6,"unit"," Participant "),entry(7,"unit","School"),entry(8,"unit","participant"),entry(9,"unit",""),entry(10,"unit","a".repeat(81)),entry(11,"unit","\nInvalid"),entry(12,"unit","A".repeat(80)),entry(13,"occasion","Wrong section"));
    p.collection.records.push(entry(14,"occasion","a".repeat(121)),entry(15,"occasion","B".repeat(120)),entry(16,"instrument","a".repeat(201)),entry(17,"instrument","C".repeat(200)),entry(18,"instrument","Bad\u007fTitle"));
    const result = collectionProtocolDefaults(workspace(working(p)));
    expect(result?.unitTypes).toEqual(["Participant","School","participant","A".repeat(80)]);
    expect(result?.occasionLabels).toEqual(["Baseline","B".repeat(120)]);
    expect(result?.instrumentTitles).toEqual(["Outcome","C".repeat(200)]);
  });
  it("ignores narrative-only, unspecified and not applicable sections", () => {
    const legacy = emptyProtocol(); legacy.collection.status = "specified"; legacy.collection.fields.instruments = "Narrative instrument";
    expect(collectionProtocolDefaults(workspace(working(legacy)))).toBeNull();
    const p = content(); p.design.status = "not_applicable"; p.collection.status = "unspecified";
    expect(collectionProtocolDefaults(workspace(working(p)))).toBeNull();
  });
  it.each([null,{},workspace(null),workspace(working(null)),workspace(working(content(),3)),{...workspace(working(content())),admin:false},{...workspace(working(content())),archived:true},workspace(null,[{version:1,content:null}])])("falls back on missing, malformed or ineligible source %#", value => {
    expect(collectionProtocolDefaults(value)).toBeNull();
  });
  it("initializes only a single recommendation", () => {
    expect(singleRecommendation()).toBe(""); expect(singleRecommendation([])).toBe(""); expect(singleRecommendation(["A","B"])).toBe(""); expect(singleRecommendation(["A"])).toBe("A");
  });
});
