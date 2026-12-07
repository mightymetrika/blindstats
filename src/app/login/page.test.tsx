// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./actions", () => ({ login: vi.fn(), signup: vi.fn() }));
import LoginPage from "./page";

afterEach(cleanup);
describe("Login public information link", () => {
  it("exposes the policies without replacing the sign-in or account creation controls", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: "About, pricing, terms and privacy policy" })).toHaveAttribute("href", "/policies");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });
});
