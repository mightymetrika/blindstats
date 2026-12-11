import {describe,it,expect} from "vitest";
import {emptyProtocol,validateProtocol,protocolAccess,addressedCount,timingNote,type Version,type Workspace} from "./model";
import {exportProtocol} from "./export";
const admin=["study.manage","membership.manage","capability.manage"];
const analyst=["analysis.lock","unblinding.request","unblinded.receive"];
const custodian=["blinding.configure","blinding.create","unblinding.authorize"];
const version=(content=emptyProtocol()):Version=>({version:1,base_version:0,content,schema_version:1,committed_at:"2026-12-11T12:00:00Z",committed_by:"actor",reason:""});
describe("protocol access",()=>{
  it("does not expose protocol to ordinary members",()=>expect(protocolAccess(new Set()).view).toBe(false));
  it("supports administrators, readers and editors",()=>{
    expect(protocolAccess(new Set(admin))).toEqual({admin:true,edit:true,view:true});
    expect(protocolAccess(new Set(["protocol.view"]))).toEqual({admin:false,edit:false,view:true});
    expect(protocolAccess(new Set(["protocol.edit"]))).toEqual({admin:false,edit:true,view:true});
  });
  it("denies isolated analysts even if a protocol grant or admin grants remain",()=>{
    for(const cap of analyst) expect(protocolAccess(new Set([...admin,cap,"protocol.edit","protocol.view"]))).toEqual({admin:false,edit:false,view:false});
    expect(protocolAccess(new Set([...admin,...analyst,...custodian])).admin).toBe(true);
  });
});
describe("protocol document",()=>{
  it("supports partial specification without design restrictions",()=>{
    const d=emptyProtocol(); expect(addressedCount(d)).toBe(0);expect(validateProtocol(d)).toBe(true);
    d.design.status="specified";d.design.fields.design="Single group";
    d.assignment.status="specified";d.assignment.fields.plan="Random assignment to data collectors";
    d.ethics.status="not_applicable";
    expect(addressedCount(d)).toBe(3);expect(validateProtocol(d)).toBe(true);
    expect(emptyProtocol().design.fields.design).toBe("");
  });
  it("rejects blank specified, hidden text, wrong keys and long fields",()=>{
    const d=emptyProtocol();d.analysis.status="specified";expect(validateProtocol(d)).toBe(false);
    d.analysis.fields.approach=" ";expect(validateProtocol(d)).toBe(false);
    d.analysis.fields.approach="valid";expect(validateProtocol(d)).toBe(true);
    d.analysis.status="not_applicable";expect(validateProtocol(d)).toBe(false);
    d.analysis.status="specified";d.analysis.fields.approach="x".repeat(4001);expect(validateProtocol(d)).toBe(false);
    d.analysis.fields.approach="valid";d.analysis.fields.unexpected="x";expect(validateProtocol(d)).toBe(false);
  });
  it("bounds aggregate text",()=>{
    const d=emptyProtocol();for(const v of Object.values(d)){v.status="specified";for(const key of Object.keys(v.fields))v.fields[key]="x".repeat(4000);}
    expect(validateProtocol(d)).toBe(false);
  });
  it("uses precise chronology without asserting when collection began or data were accessed",()=>{
    const d=emptyProtocol();d.analysis.status="specified";d.analysis.fields.approach="Model";
    const observed=[{kind:"first_response",label:"First response",occurred_at:"2026-12-10T12:00:00Z",source:"collection",reference:"s"}];
    expect(timingNote(version(d),observed)).toContain("after the first response recorded in BlindStats");
    expect(timingNote(version(d),[])).toBeNull();expect(timingNote(version(),observed)).toBeNull();
  });
});
describe("protocol exports",()=>{
  it("separates draft, committed versions and evidence; excludes access roster",()=>{
    const d=emptyProtocol();d.background.status="specified";d.background.fields.rationale="<script>\n# Heading";
    const w:Workspace={draft:{revision:2,base_version:1,content:d,updated_at:"2026-12-11",updated_by:"actor"},versions:[version()],events:[],observations:[],members:[{id:"private",name:"Private email",access:"editor"}],admin:true,edit:true,archived:false,study_name:"Example",protection:"managed_at_rest_v1",observed_at:"2026-12-11"};
    const j=JSON.parse(exportProtocol(w,"s","json"));expect(j.working_draft.content).toEqual(d);expect(j.committed_versions[0].content).toEqual(emptyProtocol());expect(j.members).toBeUndefined();
    const md=exportProtocol(w,"s","md");expect(md).toContain("Working draft — not a commitment");expect(md).toContain("\\<script\\>");expect(md).not.toContain("<script>");expect(md).not.toContain("Private email");
  });
});
