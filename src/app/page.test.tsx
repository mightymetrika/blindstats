// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Home from "./page";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("REDIRECT"); }) }));

function session(data: unknown, error: unknown = null) {
  const getClaims = vi.fn().mockResolvedValue({ data, error });
  vi.mocked(createClient).mockResolvedValue({ auth: { getClaims } } as unknown as Awaited<ReturnType<typeof createClient>>);
  return getClaims;
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Public landing page", () => {
  it("shows the agreed RMS headline, six workflows, signup, sign-in and policy links to a signed-out visitor", async () => {
    const getClaims = session(null);
    render(await Home());
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Your research management system." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login?mode=signup");
    expect(screen.getAllByRole("link", { name: "Sign in" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Sign in" }).every(link => link.getAttribute("href") === "/login")).toBe(true);
    expect(within(screen.getByRole("region", { name: "Research workflows" })).getAllByRole("heading", { level: 2 })).toHaveLength(6);
    expect(screen.getByRole("link", { name: "Hosted research preview · Synthetic data only" })).toHaveAttribute("href", "/policies");
    expect(screen.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/policies#membership");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/policies#terms");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/policies#privacy");
    expect(document.querySelectorAll('img[src="/brand/blindstats-logo.svg"]')).toHaveLength(1);
  });
  it("redirects a verified signed-in member directly to Studies", async () => {
    session({ claims: { sub: "member" } });
    await expect(Home()).rejects.toThrow("REDIRECT");
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/studies");
  });
  it("renders the public page when the session is expired or invalid", async () => {
    session({ claims: { sub: "unverified" } }, { message: "Invalid JWT" });
    render(await Home());
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
  it("does not redirect claims without a subject", async () => {
    session({ claims: {} });
    render(await Home());
    expect(redirect).not.toHaveBeenCalled();
  });
});
