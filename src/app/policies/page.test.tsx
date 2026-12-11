// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PoliciesPage from "./page";

afterEach(cleanup);
describe("Public information and policies", () => {
  it("renders public terms, privacy, support and the synthetic-only restriction without account context", () => {
    render(<PoliciesPage />);
    expect(screen.getByRole("link", { name: "blindstats" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("heading", { name: "About BlindStats" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Early research preview — synthetic data only" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Research preview restriction" })).toHaveAttribute("id", "research-preview");
    expect(screen.getByRole("heading", { name: "Terms of use" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Privacy policy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "contact@mightymetrika.com" })).toHaveAttribute("href", "mailto:contact@mightymetrika.com");
    expect(screen.getByRole("link", { name: "Sign in or create an account" })).toHaveAttribute("href", "/login");
  });
  it("discloses the accepted Free and Pro allowances and recurring price", () => {
    render(<PoliciesPage />);
    const [free, pro] = screen.getAllByRole("article");
    expect(within(free).getByText("$0")).toBeInTheDocument();
    for (const text of ["3 active sponsored Studies", "100 MiB hosted research storage", "1,000 units per new randomization plan"]) expect(within(free).getByText(text)).toBeInTheDocument();
    expect(pro).toHaveTextContent("$10 USD/month + applicable tax");
    for (const text of ["20 active sponsored Studies", "1 GiB hosted research storage", "10,000 units per new randomization plan"]) expect(within(pro).getByText(text)).toBeInTheDocument();
    expect(screen.getByText(/Pro renews monthly until canceled/)).toBeInTheDocument();
  });
  it("provides cancellation and refund destinations and distinguishes cancellation from deletion", () => {
    render(<PoliciesPage />);
    expect(screen.getByRole("link", { name: "Link account" })).toHaveAttribute("href", "https://app.link.com/");
    expect(screen.getByRole("link", { name: "refund eligibility and request procedures" })).toHaveAttribute("href", "https://support.link.com/questions/requesting-a-refund-for-a-sold-through-link-payment");
    expect(screen.getByText(/Archiving and cancellation are not deletion/)).toBeInTheDocument();
  });
});
