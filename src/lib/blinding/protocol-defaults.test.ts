import { describe, expect, it, vi } from "vitest";
import { emptyProtocol } from "../protocol/model";
import { normalizeSection, upgradeProtocol, type Entry, type Value } from "../protocol/structured";
import { blindingProtocolDefaults, blindingProtocolSourceLabel, blindingProtocolWarnings, loadBlindingProtocolDefaults } from "./protocol-defaults";

const entry = (values: Record<string, Value>, n = 1): Entry => ({ id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`, kind: "protection", name: "PRIVATE NAME", notes: "PRIVATE NOTES", values, extras: [] });
function content(values: Record<string, Value> = { information: "Intervention condition identity", analysisLock: true, independentAuthorization: true }) {
  const p = upgradeProtocol(emptyProtocol());
  p.blinding = normalizeSection({ ...p.blinding, records: [entry(values)] });
  return p;
}
const working = (p: unknown, base_version = 0) => ({ revision: 7, base_version, content: p });
const workspace = (draft: unknown, versions: unknown[] = []) => ({ admin: false, edit: false, archived: false, draft, versions, events: ["PRIVATE EVENT"] });
const baseline = { lifecycle: "active", state: "setup", view: "plan", active: false, caps: new Set(["blinding.configure", "protocol.view"]) };

describe("Blinding Protocol recommendations", () => {
  it("projects only the compatible fields for an authorized reader, preserving source content", () => {
    const p = content({ information: " Intervention condition identity ", analysisLock: true, independentAuthorization: false, disclosure: "PRIVATE DISCLOSURE", roles: ["PRIVATE ROLE"] });
    const before = JSON.stringify(p);
    expect(blindingProtocolDefaults(workspace(working(p)))).toEqual({ source: { kind: "draft", revision: 7, baseVersion: 0 }, target: "Intervention condition identity", analysisLock: true, independentAuthorization: false });
    expect(JSON.stringify(p)).toBe(before);
  });
  it("distinguishes unchanged committed bases from changed saved drafts and never recovers removed fields", () => {
    const p = content(); const versions = [{version: 2, content: p}];
    const same = Object.fromEntries(Object.entries(p).reverse());
    const committed = blindingProtocolDefaults(workspace(working(same, 2), versions));
    expect(committed?.source).toEqual({kind:"committed",version:2});
    expect(blindingProtocolSourceLabel(committed!.source)).toBe("Protocol version 2");
    const changed = content({analysisLock:false});
    const draft = blindingProtocolDefaults(workspace(working(changed, 2), versions));
    expect(draft).toEqual({source:{kind:"draft",revision:7,baseVersion:2},target:null,analysisLock:false,independentAuthorization:null});
    expect(blindingProtocolSourceLabel(draft!.source)).toBe("Saved Protocol draft (revision 7)");
    const removed = upgradeProtocol(emptyProtocol());
    expect(blindingProtocolDefaults(workspace(working(removed, 2), versions))).toBeNull();
  });
  it("selects the highest committed version when there is no draft", () => {
    expect(blindingProtocolDefaults(workspace(null,[{version:3,content:content()},{version:1,content:content({information:"Old"})}]))?.source).toEqual({kind:"committed",version:3});
  });
  it.each(["a".repeat(201), "Bad\nTarget", "Bad\u007fTarget", "Bad\u2028Target"])("does not truncate or sanitize incompatible targets %#", information => {
    expect(blindingProtocolDefaults(workspace(working(content({information,analysisLock:true}))))).toMatchObject({target:null,analysisLock:true});
  });
  it("accepts the exact length boundary", () => {
    expect(blindingProtocolDefaults(workspace(working(content({information:"A".repeat(200)}))))?.target).toBe("A".repeat(200));
  });
  it("ignores ambiguous records, legacy narrative, unspecified or invalid sections", () => {
    const p = content(); p.blinding.records.push(entry({information:"Other"},2));
    const legacy = emptyProtocol(); legacy.blinding.status = "specified"; legacy.blinding.fields.strategy = "Narrative";
    const invalid = content(); invalid.blinding.status = "not_applicable";
    for (const value of [p,legacy,invalid,upgradeProtocol(emptyProtocol()),content({analysisLock:"true"})]) expect(blindingProtocolDefaults(workspace(working(value)))).toBeNull();
  });
  it.each([null,{},workspace(null),workspace(working(null)),workspace(working(content(),3)),{...workspace(working(content())),archived:true},workspace(null,[{version:1,content:null}]),workspace(null,[{version:1,content:content()},{version:1,content:content()}])])("falls back for unavailable or malformed sources %#", value => {
    expect(blindingProtocolDefaults(value)).toBeNull();
  });
  it("warns only when a saved policy is weaker than an affirmative requirement", () => {
    const required = blindingProtocolDefaults(workspace(working(content())));
    const weaker = {require_analysis_lock:false,authorization_policy:"self_authorization"};
    const stronger = {require_analysis_lock:true,authorization_policy:"independent"};
    expect(blindingProtocolWarnings(required,weaker)).toEqual({analysisLock:true,independentAuthorization:true});
    expect(blindingProtocolWarnings(required,stronger)).toEqual({analysisLock:false,independentAuthorization:false});
    const noRequirements: Record<string, Value>[] = [{analysisLock:false,independentAuthorization:false},{information:"Only target"}];
    for (const values of noRequirements) {
      expect(blindingProtocolWarnings(blindingProtocolDefaults(workspace(working(content(values)))),weaker)).toEqual({analysisLock:false,independentAuthorization:false});
    }
  });
});

describe("Optional authorized read", () => {
  it.each([baseline.caps,new Set(["study.manage","membership.manage","capability.manage","blinding.configure"]),new Set(["blinding.configure","blinding.create","unblinding.authorize","protocol.view"])])("allows an eligible reader %#", async caps => {
    const read = vi.fn(async () => ({data:workspace(working(content())),error:null}));
    expect(await loadBlindingProtocolDefaults({...baseline,caps},read)).toMatchObject({target:"Intervention condition identity"});
    expect(read).toHaveBeenCalledTimes(1);
  });
  it.each([{lifecycle:"archived"},{state:"blinded"},{view:"roles"},{view:"blinding"},{active:true},{caps:new Set(["protocol.view"])},{caps:new Set(["blinding.configure"])},{caps:new Set(["blinding.configure","protocol.view","analysis.lock"])},{caps:new Set(["blinding.configure","protocol.edit","unblinding.request"])}])("does not fetch ineligible context %#", async context => {
    const read = vi.fn(async () => ({data:workspace(working(content())),error:null}));
    expect(await loadBlindingProtocolDefaults({...baseline,...context},read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it("falls back on denial, thrown RPC or empty response", async () => {
    expect(await loadBlindingProtocolDefaults(baseline,async()=>({data:workspace(working(content())),error:{code:"42501"}}))).toBeNull();
    expect(await loadBlindingProtocolDefaults(baseline,async()=>{throw new Error("Unavailable");})).toBeNull();
    expect(await loadBlindingProtocolDefaults(baseline,async()=>({data:null,error:null}))).toBeNull();
  });
});
