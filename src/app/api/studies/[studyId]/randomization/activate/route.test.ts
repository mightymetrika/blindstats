import { createClient as createAdminClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { RANDOMIZATION_ENGINE_VERSION } from "@/lib/randomization/plan";
import { issueProtocolReference } from "@/lib/randomization/protocol-provenance-server";
import { mapProtocolRandomization } from "@/lib/randomization/protocol-defaults";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/config", () => ({ getSupabaseConfig: () => ({ url: "https://example.supabase.co", publishableKey: "test" }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const studyId = "11111111-1111-4111-8111-111111111111";
const workflowId = "22222222-2222-4222-8222-222222222222";
const actor = "33333333-3333-4333-8333-333333333333";
const plan = { engineVersion: RANDOMIZATION_ENGINE_VERSION, armIds: ["A", "B"], method: { kind: "merged-block", ratio: [1, 1] }, strata: [{ id: "all", capacity: 6 }] };
const ctx = { params: Promise.resolve({ studyId }) };
const user = vi.mocked(createUserClient);
const admin = vi.mocked(createAdminClient);
function request(body: unknown = { workflowId, plan }, origin = "https://example.test") {
  return new Request(`https://example.test/api/studies/${studyId}/randomization/activate`, { method: "POST", headers: { origin }, body: JSON.stringify(body) });
}
function auth(allowed = true, signedIn = true) {
  const rpc = vi.fn().mockResolvedValue({ data: allowed, error: null });
  user.mockResolvedValue({ auth: { getClaims: vi.fn().mockResolvedValue({ data: signedIn ? { claims: { sub: actor } } : null, error: null }) }, rpc } as unknown as Awaited<ReturnType<typeof createUserClient>>);
  return rpc;
}
const safe = { workflowId, activatedAt: "2026-12-02T19:00:00+00:00", planVersion: 1, commitment: "a".repeat(64) };
function activate(data: unknown = safe, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  admin.mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);
  return rpc;
}

describe("server-controlled randomization activation", () => {
  beforeEach(() => vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "server-only-test"));
  afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
  it("rejects cross-origin requests before authentication", async () => {
    expect((await POST(request(undefined, "https://untrusted.test"), ctx)).status).toBe(403);
    expect(user).not.toHaveBeenCalled();
  });
  it("requires verified authentication", async () => {
    auth(true, false);
    expect((await POST(request(), ctx)).status).toBe(401);
    expect(admin).not.toHaveBeenCalled();
  });
  it("checks configure capability before privileged operations", async () => {
    const rpc = auth(false);
    expect((await POST(request(), ctx)).status).toBe(403);
    expect(rpc).toHaveBeenCalledWith("has_study_capability", { target_study_id: studyId, target_capability: "randomization.configure" });
    expect(admin).not.toHaveBeenCalled();
  });
  it.each([{ workflowId, plan, actor }, { workflowId, plan, sequences: [["A"]] }, { workflowId, plan, seed: 1 }, { workflowId, plan: { ...plan, method: { kind: "merged-block", ratio: [0, 1] } } }])("rejects untrusted activation payloads", async (body) => {
    auth();
    expect((await POST(request(body), ctx)).status).toBe(400);
    expect(admin).not.toHaveBeenCalled();
  });
  it("requires server-only configuration", async () => {
    auth(); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect((await POST(request(), ctx)).status).toBe(503);
    expect(admin).not.toHaveBeenCalled();
  });
  it("generates on the server, binds the verified actor, and allowlists response fields", async () => {
    auth(); const rpc = activate({ ...safe, sequences: ["A", "B"], salt: "SECRET" });
    const result = await POST(request(), ctx);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(await result.json()).toEqual(safe);
    expect(rpc).toHaveBeenCalledWith("activate_randomization_v1", {
      p_study_id: studyId, p_actor_id: actor, p_workflow_id: workflowId, p_plan: plan,
      p_sequences: [{ stratumId: "all", armIds: expect.arrayContaining(["A", "B"]) }], p_salt: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(rpc.mock.calls[0][1].p_sequences[0].armIds).toHaveLength(6);
  });
  const projection={source:{kind:"draft",revision:1,baseVersion:0},assignment:{id:workflowId,method:["independent"],destinations:[],strata:[],hasOtherDestinations:false,ratio:null}};
  function token(){return issueProtocolReference(studyId,actor,projection,mapProtocolRandomization(projection)!,"server-only-test");}
  it("rederives signed initialization evidence and sends it only to the transaction wrapper",async()=>{
    const userRpc=auth();userRpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:projection,error:null});
    const rpc=activate();const result=await POST(request({workflowId,plan,protocolReference:token()}),ctx);
    expect(result.status).toBe(200);expect(await result.json()).toEqual(safe);
    expect(userRpc).toHaveBeenCalledWith("get_randomization_protocol_source_v1",{p_study_id:studyId,p_source:projection.source});
    expect(rpc).toHaveBeenCalledWith("activate_randomization_with_protocol_v1",expect.objectContaining({p_projection:projection,p_provenance:{source:projection.source,assignmentId:workflowId,mappingVersion:"blindstats.protocol.randomization.v1",mapped:{method:"independent"}}}));
  });
  it.each([null,{...projection,source:{kind:"draft",revision:2,baseVersion:0}}])("falls back when the original source cannot be verified %j",async source=>{
    const userRpc=auth();userRpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:source,error:null});
    const rpc=activate();expect((await POST(request({workflowId,plan,protocolReference:token()}),ctx)).status).toBe(200);
    expect(rpc.mock.calls[0][0]).toBe("activate_randomization_v1");
  });
  it("ignores invalid evidence without making a source request",async()=>{
    const userRpc=auth();const rpc=activate();
    expect((await POST(request({workflowId,plan,protocolReference:"invalid.token"}),ctx)).status).toBe(200);
    expect(userRpc).toHaveBeenCalledTimes(2);expect(rpc.mock.calls[0][0]).toBe("activate_randomization_v1");
  });
  it("checks total sponsored plan capacity before sequence generation or privileged calls", async () => {
    const rpc = auth();
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null });
    const result = await POST(request(), ctx);
    expect(result.status).toBe(409);
    expect(await result.text()).toContain("Study sponsor membership");
    expect(rpc).toHaveBeenCalledWith("check_randomization_capacity_v1", { p_study_id: studyId, p_workflow_id: workflowId, p_plan: plan });
    expect(admin).not.toHaveBeenCalled();
  });
  it("fails closed when the allowance cannot be checked", async () => {
    const rpc = auth();
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: null, error: { message: "private detail" } });
    const result = await POST(request(), ctx);
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("private detail");
    expect(admin).not.toHaveBeenCalled();
  });
  it("handles a quota change between preflight and activation", async () => {
    auth(); activate(null, { code: "BS001", message: "private detail" });
    const result = await POST(request(), ctx);
    expect(result.status).toBe(409);
    expect(await result.text()).toContain("Study sponsor membership");
  });
  it("does not return raw database errors", async () => {
    auth(); activate(null, { code: "23505", message: "private sequence" });
    const result = await POST(request(), ctx);
    expect(result.status).toBe(409);
    expect(await result.text()).not.toContain("private sequence");
  });
  it("sanitizes uncertain network failures without claiming activation failed", async () => {
    auth(); const rpc = activate(); rpc.mockRejectedValueOnce(new Error("private sequence"));
    const result = await POST(request(), ctx);
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("private sequence");
  });
  it("honors the transaction's second authorization check", async () => {
    auth(); activate(null, { code: "42501", message: "private sequence" });
    expect((await POST(request(), ctx)).status).toBe(403);
  });
});
