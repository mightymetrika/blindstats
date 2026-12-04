// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpgradeButton } from "./UpgradeButton";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("Upgrade Checkout", () => {
  it("posts only to the existing endpoint and permits retry after a conflict", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "A subscription already exists. Manage your subscription through Link." }) });
    vi.stubGlobal("fetch", fetcher);
    render(<UpgradeButton />);
    const button = screen.getByRole("button", { name: "Upgrade to Pro" });
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("A subscription already exists");
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/billing/checkout", { method: "POST", cache: "no-store" });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("rejects a non-Stripe redirect even if the endpoint reports success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ url: "https://example.com/checkout" }) }));
    render(<UpgradeButton />);
    await userEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to open Checkout");
    expect(screen.getByRole("button", { name: "Upgrade to Pro" })).toBeEnabled();
  });
});
