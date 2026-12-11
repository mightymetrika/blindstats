// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./actions", () => ({ login: vi.fn(), signup: vi.fn() }));
import LoginPage from "./page";

afterEach(cleanup);
describe("Login and account creation", () => {
  it("preserves sign-in, account creation navigation, reset and public policies", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: "About, pricing, terms and privacy policy" })).toHaveAttribute("href", "/policies");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByText("Sign in to work with persistent Studies.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/login?mode=signup");
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByLabelText("Display name")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("link", { name: "blindstats" })).toHaveAttribute("href", "/");
  });
  it("shows account creation directly from the landing page CTA", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ mode: "signup" }) }));
    expect(screen.getByRole("heading", { name: "Create account" })).toBeInTheDocument();
    expect(screen.queryByText("Create your BlindStats account.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("link", { name: "Forgot password?" })).not.toBeInTheDocument();
  });
  it("retains the password-reset confirmation on direct login", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ reset: "success" }) }));
    expect(screen.getByRole("status")).toHaveTextContent("Your password has been updated.");
  });
});
