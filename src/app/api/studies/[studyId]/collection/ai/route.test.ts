import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ claims: vi.fn(), rpc: vi.fn(), admin: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getClaims: mocks.claims } }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.admin }));
import { POST } from "./route";
import { AI_MODEL } from "@/lib/collection/ai";
const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", studyId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", origin = "http://localhost:3000";
const input = { prompt: "Synthetic score", draft: null, consent: true };
const definition = { schemaVersion: 1, title: "Synthetic outcome", items: [{ id: "score", label: "Score", type: "integer" }] };
function request(body: unknown = input, from = origin) { return new Request(`${origin}/api/studies/${studyId}/collection/ai`, { method: "POST", headers: { origin: from, "content-type": "application/json" }, body: JSON.stringify(body) }); }
function run(body: unknown = input, from = origin) { return POST(request(body, from), { params: Promise.resolve({ studyId }) }); }
function provider(finish_reason = "stop") { return Response.json({ model: AI_MODEL, usage: { prompt_tokens: 100, completion_tokens: 20 }, choices: [{ finish_reason, message: { content: JSON.stringify({ ...definition, items: [{ ...definition.items[0], options: null }] }) } }] }); }
beforeEach(() => {
  vi.resetAllMocks();
  for (const [k,v] of Object.entries({ OPENAI_PROJECT_ID: "proj_fixture", BLINDSTATS_AI_PRICE_REVIEW_UNTIL: new Date(Date.now()+86400000).toISOString().slice(0,10), BLINDSTATS_AI_ENABLED: "true", OPENAI_API_KEY: "fixture-only", SUPABASE_SERVICE_ROLE_KEY: "service-fixture", NEXT_PUBLIC_SUPABASE_URL: "https://kfrfemqoalzxwzecyjjf.supabase.co", BLINDSTATS_APP_URL: origin, VERCEL_ENV: "" })) vi.stubEnv(k,v);
  mocks.claims.mockResolvedValue({ data: { claims: { sub: actor } }, error: null });
  mocks.admin.mockReturnValue({ rpc: mocks.rpc });
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.fetch.mockImplementation(async () => provider());
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("AI route", () => {
  it("never calls provider while disabled, cross-origin, unauthenticated or invalid", async () => {
    vi.stubEnv("BLINDSTATS_AI_ENABLED", "false"); expect((await run()).status).toBe(503);
    vi.stubEnv("BLINDSTATS_AI_ENABLED", "true"); expect((await run(input,"https://example.invalid")).status).toBe(403);
    mocks.claims.mockResolvedValueOnce({ data: null, error: null }); expect((await run()).status).toBe(401);
    expect((await run({ ...input, consent: false })).status).toBe(400);
    expect((await run({ ...input, actor })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("does not dispatch without a confirmed reservation, including quota and access denial", async () => {
    for (const [code,status] of [["42501",403],["BS004",429],["BS003",503]] as const) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code } }); expect((await run()).status).toBe(status);
    }
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null }); expect((await run()).status).toBe(503);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("reserves using the authenticated actor, dispatches once, settles before returning a suggestion", async () => {
    const r = await run(); expect(r.status).toBe(200); expect(await r.json()).toEqual({ definition });
    expect(mocks.rpc).toHaveBeenCalledTimes(2); expect(mocks.fetch).toHaveBeenCalledTimes(1);
    const [name,args] = mocks.rpc.mock.calls[0]; expect(name).toBe("collection_ai_reserve_v1"); expect(args).toMatchObject({ p_actor: actor, p_study: studyId });
    expect(mocks.rpc.mock.calls[1]).toEqual(["collection_ai_settle_v1", { p_request: args.p_request, p_input: 100, p_output: 20 }]);
    expect(mocks.rpc.mock.invocationCallOrder[0]).toBeLessThan(mocks.fetch.mock.invocationCallOrder[0]);
    expect(mocks.fetch.mock.invocationCallOrder[0]).toBeLessThan(mocks.rpc.mock.invocationCallOrder[1]);
    expect(mocks.fetch.mock.calls[0][0]).toBe("https://api.openai.com/v1/chat/completions");
    const payload = JSON.parse(mocks.fetch.mock.calls[0][1].body);
    expect(JSON.stringify(payload)).not.toContain(actor); expect(JSON.stringify(payload)).not.toContain(studyId);
  });
  it("settles accounted truncation, never returns a proposal if reconciliation fails", async () => {
    mocks.fetch.mockResolvedValueOnce(provider("length")); expect((await run()).status).toBe(422);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    mocks.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: null, error: { code: "unknown" } });
    const r = await run(); expect(r.status).toBe(503); expect(await r.json()).not.toHaveProperty("definition");
  });
  it("retains the reservation and never automatically retries ambiguous failures", async () => {
    mocks.fetch.mockRejectedValueOnce(new Error("private diagnostic")); const r = await run(); expect(r.status).toBe(503);
    expect(await r.text()).not.toContain("private diagnostic"); expect(mocks.rpc).toHaveBeenCalledTimes(1); expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});
