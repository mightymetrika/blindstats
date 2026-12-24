// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PackageList, PackageScope } from "./PackageStages";

const rows = ["later", "earlier"].map(id => ({ id, created: "2026-12-20T12:00:00Z", status: "Blinded" }));
afterEach(cleanup);

it("keeps each route distinct and submits the observed set with explicit consent", () => {
  const view = render(<PackageList studyId="s" rows={rows} canAdd create={vi.fn()} />);
  expect(screen.getByText("Open blinding")).toHaveAttribute("href", "/studies/s/blinding/later");
  expect(screen.getByText("Open package 1")).toHaveAttribute("href", "/studies/s/blinding/earlier");
  const form = screen.getByText("Create separate workflow").closest("form")!;
  expect(form.checkValidity()).toBe(false);
  screen.getByLabelText(/I have reviewed linkage/).click();
  expect(form.checkValidity()).toBe(true);
  expect(new FormData(form).getAll("expectedWorkflow")).toEqual(["later", "earlier"]);
  view.rerender(<PackageList studyId="s" rows={rows} canAdd={false} create={vi.fn()} />);
  expect(screen.queryByText("Start another package")).toBeNull();
  expect(screen.getAllByRole("link")).toHaveLength(2);
});

it("identifies the current workflow and its own lock policy", () => {
  const view = render(<PackageScope studyId="s" id="earlier" receipt="alpha" lock={false} />);
  expect(screen.getByText(/Analysis lock optional/)).toBeVisible();
  view.rerender(<PackageScope studyId="s" id="later" receipt="beta" lock />);
  expect(screen.queryByText(/alpha/)).toBeNull();
  expect(screen.getByText(/Analysis lock required/)).toBeVisible();
  expect(screen.getByText(/Transformation · beta/)).toBeVisible();
});
