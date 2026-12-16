// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProtectionTargetField } from "./ProtectionTargetField";

afterEach(cleanup);
const suggestion = "Intervention condition identity";
const sourceLabel = "Protocol version 1";

describe("Protection target autofill", () => {
  it("shows ghost text without including it in form data; keyboard acceptance is explicit and does not submit", async () => {
    const user = userEvent.setup();
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form aria-label="Plan" onSubmit={submit}><ProtectionTargetField initialTarget="" suggestion={suggestion} sourceLabel={sourceLabel}/><button>Save draft</button></form>);
    const input = screen.getByLabelText("Protection target");
    const form = screen.getByRole("form",{name:"Plan"}) as HTMLFormElement;
    expect(input).toHaveValue(""); expect(input).toHaveAttribute("placeholder",suggestion);
    expect(new FormData(form).get("protectionTarget")).toBe("");
    expect(screen.getByText(/Saved plan text is visible/)).toBeInTheDocument();
    await user.tab(); expect(input).toHaveFocus();
    await user.tab(); expect(screen.getByRole("button",{name:"Use Protocol target"})).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(input).toHaveValue(suggestion); expect(input).toHaveFocus(); expect(submit).not.toHaveBeenCalled();
    await user.type(input," (masked)");
    expect(new FormData(form).get("protectionTarget")).toBe(`${suggestion} (masked)`);
    await user.click(screen.getByRole("button",{name:"Save draft"})); expect(submit).toHaveBeenCalledTimes(1);
  });
  it("does not replace an existing saved target even after it is cleared", async () => {
    const user = userEvent.setup();
    render(<ProtectionTargetField initialTarget="Existing wording" suggestion={suggestion} sourceLabel={sourceLabel}/>);
    const input = screen.getByLabelText("Protection target"); expect(input).toHaveValue("Existing wording");
    await user.clear(input); expect(screen.queryByRole("button",{name:"Use Protocol target"})).not.toBeInTheDocument();
  });
  it("preserves researcher edits when the recommendation changes", async () => {
    const user = userEvent.setup();
    const {rerender} = render(<ProtectionTargetField initialTarget="" suggestion={suggestion} sourceLabel={sourceLabel}/>);
    const input = screen.getByLabelText("Protection target"); await user.type(input,"Manual target");
    rerender(<ProtectionTargetField initialTarget="" suggestion="Changed Protocol" sourceLabel="Saved Protocol draft (revision 2)"/>);
    expect(input).toHaveValue("Manual target"); expect(screen.queryByRole("button",{name:"Use Protocol target"})).not.toBeInTheDocument();
  });
  it("retains the ordinary input when no recommendation exists", () => {
    render(<ProtectionTargetField initialTarget=""/>);
    expect(screen.getByLabelText("Protection target")).toHaveAttribute("placeholder","Treatment identity");
    expect(screen.queryByRole("button",{name:"Use Protocol target"})).not.toBeInTheDocument();
    expect(screen.queryByText(/Saved plan text is visible/)).not.toBeInTheDocument();
  });
});
