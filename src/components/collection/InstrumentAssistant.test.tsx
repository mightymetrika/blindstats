// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstrumentAssistant } from "./InstrumentAssistant";
import { blankDefinition, type Definition } from "@/lib/collection/model";
const proposal: Definition = { schemaVersion: 1, title: "Suggested outcome", items: [{ id: "score", label: "Score", type: "integer" }] };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function start() { fireEvent.change(screen.getByLabelText("Instrument instruction"), { target: { value: "Synthetic score" } }); fireEvent.click(screen.getByLabelText(/I confirm these materials/)); fireEvent.click(screen.getByRole("button", { name: "Generate suggestion" })); }
describe("Instrument assistance review", () => {
  it("requires consent, does not automatically send a draft, and only accepts after review", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ definition: proposal }) }); vi.stubGlobal("fetch", send);
    const accept = vi.fn(); render(<InstrumentAssistant studyId="study" draft={blankDefinition()} onAccept={accept} field="" secondary=""/>);
    fireEvent.click(screen.getByText("AI instrument assistance (Pro)"));
    expect(screen.getByRole("button", { name: "Generate suggestion" })).toBeDisabled();
    start(); const button = await screen.findByRole("button", { name: "Use suggestion in editor" });
    expect(accept).not.toHaveBeenCalled(); expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ prompt: "Synthetic score", draft: null, consent: true });
    fireEvent.click(button); expect(accept).toHaveBeenCalledWith(proposal);
  });
  it("blocks applying a suggestion to a changed editor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ definition: proposal }) }));
    const accept = vi.fn(), initial = blankDefinition();
    const { rerender } = render(<InstrumentAssistant studyId="study" draft={initial} onAccept={accept} field="" secondary=""/>);
    fireEvent.click(screen.getByText("AI instrument assistance (Pro)")); start(); await screen.findByRole("button", { name: "Use suggestion in editor" });
    rerender(<InstrumentAssistant studyId="study" draft={{ ...initial, title: "Edited" }} onAccept={accept} field="" secondary=""/>);
    expect(screen.getByRole("button", { name: "Use suggestion in editor" })).toBeDisabled(); expect(accept).not.toHaveBeenCalled();
  });
});
