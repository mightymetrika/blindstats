// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { RequestControls } from "./RequestControls";

afterEach(cleanup);
const locks = ["one", "two"].map(id => ({
  id, label: "Analysis " + id, lockId: "artifact-" + id, registeredAt: "2026-12-23T05:10:00Z",
}));

it("requires an explicit current lock and distinguishes its record ID from its artifact ID", async () => {
  const user = userEvent.setup();
  const view = render(<RequestControls required locks={[]} />);
  const button = screen.getByRole("button");
  const select = screen.getByRole("combobox");
  expect(button).toBeDisabled();
  view.rerender(<RequestControls required locks={locks.slice(0, 1)} />);
  expect(select).toHaveValue("");
  expect(button).toBeDisabled();
  view.rerender(<RequestControls required locks={locks} />);
  await user.selectOptions(select, "two");
  expect(select).toHaveValue("two");
  expect(button).toBeEnabled();
  expect(screen.getByText(/artifact-two/)).toBeVisible();
  expect(screen.getByText(/2026-12-23 05:10 UTC/)).toBeVisible();
  view.rerender(<RequestControls required locks={locks.slice(0, 1)} />);
  expect(button).toBeDisabled();
  expect(screen.queryByText(/artifact-two/)).toBeNull();
});

it("allows an optional lock or explicit no-lock choice without silently replacing a stale selection", async () => {
  const user = userEvent.setup();
  const view = render(<RequestControls required={false} locks={locks} />);
  const button = screen.getByRole("button");
  const select = screen.getByRole("combobox");
  expect(button).toBeEnabled();
  await user.selectOptions(select, "one");
  expect(button).toBeEnabled();
  view.rerender(<RequestControls required={false} locks={[]} />);
  expect(button).toBeDisabled();
  await user.selectOptions(select, "");
  expect(button).toBeEnabled();
});
