import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  createClient: vi.fn(), getClaims: vi.fn(), rpc: vi.fn(), from: vi.fn(), update: vi.fn(), eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn(),
  redirect: vi.fn((url: string): never => { throw new Error(`NEXT_REDIRECT:${url}`); }), revalidatePath: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
import { changeStudyLifecycle } from "./lifecycle-actions";
const studyId = "11111111-1111-4111-8111-111111111111";
function form(lifecycle: string) { const data = new FormData(); data.set("lifecycle", lifecycle); return data; }
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "actor" } }, error: null });
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  const query = { update: mocks.update, eq: mocks.eq, select: mocks.select, maybeSingle: mocks.maybeSingle };
  mocks.from.mockReturnValue(query); mocks.update.mockReturnValue(query); mocks.eq.mockReturnValue(query); mocks.select.mockReturnValue(query);
  mocks.maybeSingle.mockResolvedValue({ data: { id: studyId }, error: null });
  mocks.createClient.mockResolvedValue({ auth: { getClaims: mocks.getClaims }, rpc: mocks.rpc, from: mocks.from });
});
describe("Study lifecycle action", () => {
  it("rejects invalid lifecycle and identifier before database access", async () => {
    expect(await changeStudyLifecycle(studyId, null, form("deleted"))).toHaveProperty("error");
    expect(await changeStudyLifecycle("invalid", null, form("archived"))).toHaveProperty("error");
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it("requires authentication", async () => {
    mocks.getClaims.mockResolvedValue({ data: null, error: null });
    await expect(changeStudyLifecycle(studyId, null, form("archived"))).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("requires study.manage and never writes on a failed capability check", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    expect(await changeStudyLifecycle(studyId, null, form("archived"))).toHaveProperty("error", "You are not authorized to manage this Study.");
    expect(mocks.rpc).toHaveBeenCalledWith("has_study_capability", { target_study_id: studyId, target_capability: "study.manage" });
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("archives using only a session-bound lifecycle update and refreshes usage", async () => {
    await expect(changeStudyLifecycle(studyId, null, form("archived"))).rejects.toThrow(`NEXT_REDIRECT:/studies/${studyId}`);
    expect(mocks.update).toHaveBeenCalledWith({ lifecycle: "archived" });
    expect(mocks.eq).toHaveBeenCalledWith("id", studyId);
    expect(mocks.eq).toHaveBeenCalledWith("lifecycle", "active");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/membership");
  });
  it("restores from archived only and surfaces authoritative sponsor quota failure", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { code: "BS001", message: "private" } });
    const result = await changeStudyLifecycle(studyId, null, form("active"));
    expect(result?.error).toContain("Study sponsor"); expect(result?.error).not.toContain("private");
    expect(mocks.update).toHaveBeenCalledWith({ lifecycle: "active" });
    expect(mocks.eq).toHaveBeenCalledWith("lifecycle", "archived");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
  it("does not report success for an RLS-hidden or concurrently changed row", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await changeStudyLifecycle(studyId, null, form("active")))?.error).toContain("Refresh");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
