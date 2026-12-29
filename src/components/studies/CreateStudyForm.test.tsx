// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateStudyForm } from "./CreateStudyForm";
afterEach(cleanup);
describe("Study creation quota recovery", () => {
  it("places cancel alongside submit only when a return destination is supplied",()=>{
    const action=vi.fn(async()=>null);
    const {rerender}=render(<CreateStudyForm action={action}/>);
    expect(screen.getByLabelText("Study name")).toHaveAttribute("placeholder", "Texas Science ANCOVA");
    expect(screen.queryByRole("link",{name:"Cancel"})).not.toBeInTheDocument();
    rerender(<CreateStudyForm action={action} cancelHref="/studies"/>);
    const cancel=screen.getByRole("link",{name:"Cancel"});
    expect(cancel).toHaveAttribute("href","/studies");
    expect(cancel.parentElement).toBe(screen.getByRole("button",{name:"Create Study"}).parentElement);
  });
  it("keeps the draft and policy on a returned error and permits retry", async () => {
    const action = vi.fn(async (previous: { error: string } | null, data: FormData) => {
      void previous; void data;
      return { error: "You have reached your active sponsored Study limit." };
    });
    render(<CreateStudyForm action={action} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Study name"), "Synthetic draft");
    await user.type(screen.getByLabelText(/Description/), "Test description");
    const protection = screen.getByRole("radio", { name: /Require recipient-only encryption/ });
    await user.click(protection);
    expect(protection).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create Study" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("active sponsored Study limit");
    expect(screen.getByLabelText("Study name")).toHaveValue("Synthetic draft");
    expect(screen.getByLabelText(/Description/)).toHaveValue("Test description");
    expect(screen.getByRole("radio", { name: /Require recipient-only encryption/ })).toBeChecked();
    expect(action.mock.calls[0][1].get("fileProtection")).toBe("recipient_e2ee_v1");
    expect(screen.getByRole("link", { name: "View membership" })).toHaveAttribute("href", "/membership");
    await user.click(screen.getByRole("button", { name: "Create Study" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(action.mock.calls[1][1].get("name")).toBe("Synthetic draft");
    expect(action.mock.calls[1][1].get("description")).toBe("Test description");
    expect(action.mock.calls[1][1].get("fileProtection")).toBe("recipient_e2ee_v1");
  });
});
