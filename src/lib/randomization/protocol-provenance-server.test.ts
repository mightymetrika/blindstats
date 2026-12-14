import { describe, expect, it } from "vitest";
import { mapProtocolRandomization } from "./protocol-defaults";
import { issueProtocolReference, readProtocolReference, verifyProtocolProjection } from "./protocol-provenance-server";
const study="11111111-1111-4111-8111-111111111111", actor="22222222-2222-4222-8222-222222222222", id="33333333-3333-4333-8333-333333333333", secret="test-key";
const projection={source:{kind:"draft",revision:1,baseVersion:0},assignment:{id,method:["independent"],destinations:[],strata:[],hasOtherDestinations:false,ratio:null}};
const issue=()=>issueProtocolReference(study,actor,projection,mapProtocolRandomization(projection)!,secret)!;
describe("signed Protocol initialization source",()=>{
  it("authenticates identity and rederives only mapped fields",()=>{
    const ref=readProtocolReference(issue(),study,actor,secret)!;
    expect(verifyProtocolProjection(ref,projection)).toEqual({source:projection.source,assignmentId:id,mappingVersion:"blindstats.protocol.randomization.v1",mapped:{method:"independent"}});
  });
  it("does not expose the projection or mapped values in the reference",()=>{
    const raw=Buffer.from(issue().split(".")[0],"base64url").toString();
    expect(raw).not.toContain("independent");expect(raw).not.toContain("destinations");
  });
  it("rejects cross-Study, cross-actor and wrong-key reuse",()=>{
    expect(readProtocolReference(issue(),id,actor,secret)).toBeNull();
    expect(readProtocolReference(issue(),study,id,secret)).toBeNull();
    expect(readProtocolReference(issue(),study,actor,"other")).toBeNull();
  });
  it("rejects changed payload and malformed or oversized tokens",()=>{
    const token=issue();const [payload,sig]=token.split(".");
    const forged=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(payload,"base64url").toString()),assignmentId:actor})).toString("base64url");
    for(const value of [`${forged}.${sig}`,null,{},"x".repeat(2049),"bad.token"])expect(readProtocolReference(value,study,actor,secret)).toBeNull();
  });
  it("rejects changed revision, committed classification and projection even when mapping is unchanged",()=>{
    const ref=readProtocolReference(issue(),study,actor,secret)!;
    for(const value of [{...projection,source:{...projection.source,revision:2}},{...projection,source:{kind:"committed",version:1}},{...projection,assignment:{...projection.assignment,ratio:"ambiguous"}}])expect(verifyProtocolProjection(ref,value)).toBeNull();
  });
  it("canonicalizes property order",()=>{
    const ref=readProtocolReference(issue(),study,actor,secret)!;
    expect(verifyProtocolProjection(ref,{assignment:projection.assignment,source:projection.source})).not.toBeNull();
  });
  it("does not issue evidence without a server key",()=>{
    expect(issueProtocolReference(study,actor,projection,mapProtocolRandomization(projection)!,"")).toBeUndefined();
  });
});
