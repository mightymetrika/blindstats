// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createClient: vi.fn(), getClaims: vi.fn(), rpc: vi.fn(), billingConfig: vi.fn(), redirect: vi.fn((url: string): never => { throw new Error(`NEXT_REDIRECT:${url}`); }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/billing/config", () => ({ billingConfig: mocks.billingConfig }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/SignOutButton", () => ({ SignOutButton: () => null }));
import MembershipPage from "./page";
const membership = { planCode: "free", planLabel: "Free", entitledUntil: null, limits: { activeStudies: 3, storageBytes: 104857600, randomizationCapacity: 1000 }, usage: { activeStudies: 1, readyStorageBytes: 0, reservedStorageBytes: 0 } };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "actor" } }, error: null });
  mocks.createClient.mockResolvedValue({ auth: { getClaims: mocks.getClaims }, rpc: mocks.rpc });
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "get_my_membership_v1" ? membership : name === "get_my_collection_usage_v1" ? { usedBytes: 0, limitBytes: 26214400 } : { status: "none", hasCustomer: false }, error: null }));
  mocks.billingConfig.mockReturnValue({ key: "server-only-test-marker" });
  mocks.redirect.mockImplementation((url: string): never => { throw new Error(`NEXT_REDIRECT:${url}`); });
});
afterEach(cleanup);
describe("Membership page", () => {
  it("uses only self-scoped RPCs and does not expose configuration", async () => {
    render(await MembershipPage());
    expect(mocks.rpc.mock.calls).toEqual([["get_my_membership_v1"], ["get_my_billing_v1"], ["get_my_collection_usage_v1"]]);
    expect(screen.getByRole("heading", { name: "Membership" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Studies" })).toHaveAttribute("href", "/studies");
    expect(screen.queryByRole("link", { name: "View Studies" })).not.toBeInTheDocument();
    expect(screen.getByText("Hosted collection data")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upgrade to Pro" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About, pricing, terms and privacy policy" })).toHaveAttribute("href", "/policies");
    expect(document.body.textContent).not.toContain("server-only-test-marker");
  });
  it("requires an authenticated account before loading private usage", async () => {
    mocks.getClaims.mockResolvedValue({ data: null, error: null });
    await expect(MembershipPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not invent a plan or permit an upgrade if the membership lookup fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "private diagnostic" } });
    render(await MembershipPage());
    expect(screen.getByRole("alert")).toHaveTextContent("Membership information unavailable");
    expect(screen.queryByRole("button", { name: "Upgrade to Pro" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("private diagnostic");
  });
});
