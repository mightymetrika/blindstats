import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createClient: vi.fn(), getClaims: vi.fn(), from: vi.fn(), insert: vi.fn(), redirect: vi.fn((url: string): never => { throw new Error(`NEXT_REDIRECT:${url}`); }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import { createStudy } from "./actions";
function form() { const data = new FormData(); data.set("name", " Synthetic "); data.set("description", " Test "); data.set("fileProtection", "recipient_e2ee_v1"); return data; }
beforeEach(() => {
  vi.clearAllMocks(); mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "actor" } }, error: null });
  mocks.insert.mockResolvedValue({ error: null }); mocks.from.mockReturnValue({ insert: mocks.insert });
  mocks.createClient.mockResolvedValue({ auth: { getClaims: mocks.getClaims }, from: mocks.from });
});
describe("create Study action", () => {
  it("keeps existing creation fields and success navigation", async () => {
    await expect(createStudy(null, form())).rejects.toThrow("NEXT_REDIRECT:/studies");
    expect(mocks.insert).toHaveBeenCalledWith({ name: "Synthetic", description: "Test", file_protection: "recipient_e2ee_v1" });
  });
  it("returns actionable quota errors instead of throwing a route error", async () => {
    mocks.insert.mockResolvedValue({ error: { code: "BS001", message: "private" } });
    const result = await createStudy(null, form());
    expect(result?.error).toContain("active sponsored Study limit"); expect(result?.error).not.toContain("private");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it("rejects invalid policy or missing name without inserting", async () => {
    const invalid = form(); invalid.set("fileProtection", "bad");
    expect(await createStudy(null, invalid)).toHaveProperty("error");
    invalid.delete("name"); expect(await createStudy(null, invalid)).toHaveProperty("error");
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("requires authentication before creating a Study", async () => {
    mocks.getClaims.mockResolvedValue({ data: null, error: null });
    await expect(createStudy(null, form())).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
