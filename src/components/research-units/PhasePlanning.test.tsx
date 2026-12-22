// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResearchUnitsWorkspace } from "./ResearchUnitsWorkspace";
import { parseFilters, type Overview } from "@/lib/research-units/model";
import type { Choice, Phase } from "@/lib/research-units/phases";
const { rpc, push, refresh } = vi.hoisted(() => ({ rpc: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
const id = "11111111-1111-4111-8111-111111111111";
const u = {
  id,
  research_id: "U01",
  parent_id: null,
  parent_research_id: null,
  unit_type: "Plot",
  created_at: "2024-01-01",
  scheduled_count: 0,
  recorded_count: 0,
  plans: 1,
  open_count: 1,
  open_names: ["Observation"],
  ended: 0,
};
const u2 = {
  ...u,
  id: "22222222-2222-4222-8222-222222222222",
  research_id: "U02",
  plans: 0,
  open_count: 0,
  open_names: [],
};
const choice: Choice = {
  phase_id: "abc",
  name: "Observation",
  rule: { unit: "Days", min: 2, max: 6 },
  source: "protocol",
  source_version: 1,
  position_index: 1,
};
const second: Choice = {
  ...choice,
  name: "Preparation",
  phase_id: "def",
  position_index: 2,
  rule: { unit: "Weeks", fixed: 2 },
};
const phase: Phase = {
  ...choice,
  unit_id: id,
  time_unit: "Days",
  duration: 4,
  revision: 2,
  planned_start: "2024-01-01",
  planned_end: "2024-01-04",
  actual_start: "2024-01-02",
  actual_end: null,
  recorded_at: "2024-01-02T00:00:00Z",
  removed: false,
};
function workspace(
  archived = false,
  entries: Phase[] = [phase],
  choices: Choice[] = [choice, second],
  rows = [u, u2],
) {
  const overview: Overview = {
    units: rows,
    totals: { units: 52, scheduled: 0, recorded: 0 },
    selected: u,
    matched: 52,
    tasks: [],
    phases: {
      entries,
      choices,
      types: ["Plot"],
      parentName: null,
      withPlans: 1,
      withOpen: 1,
      withEnds: 0,
      version: 2,
    },
  };
  return (
    <ResearchUnitsWorkspace
      studyId="study"
      archived={archived}
      overview={overview}
      filters={parseFilters({ unit: id })}
      recommendations={null}
    />
  );
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("Research unit phase workflow", () => {
  it("shows progress, dates and the pinned version without fetching history or writing", () => {
    render(workspace());
    expect(screen.getByText("Start only: Observation")).toBeVisible();
    expect(screen.getByText(/A later Protocol/)).toBeVisible();
    expect(screen.getByText("2024-01-01 – 2024-01-04")).toBeVisible();
    expect(screen.getByText(/2024-01-02 · No end/)).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("applies a multi-phase plan once and leaves unresolved choices blank", async () => {
    rpc.mockResolvedValue({ data: { added: 3, kept: 1 } });
    render(workspace());
    fireEvent.click(screen.getByLabelText("Select all units on this page"));
    click("Plan phases (2)");
    click("Add all Protocol phases");
    const durations = screen.getAllByLabelText("Planned duration (optional)");
    expect(durations[0]).toHaveValue(null);
    expect(durations[1]).toHaveValue(2);
    expect(rpc).not.toHaveBeenCalled();
    click("Apply 2 phases to 2 units");
    expect(await screen.findByText(/Existing plans left unchanged: 1/)).toBeVisible();
    expect(rpc).toHaveBeenCalledExactlyOnceWith("unit_phases_apply_v1", {
      p_study_id: "study",
      p_units: [id, u2.id],
      p_phases: [
        { id: "abc", version: 1, source: "protocol", duration: null, unit: "Days", start: null, end: null },
        { id: "def", version: 1, source: "protocol", duration: 2, unit: "Weeks", start: null, end: null },
      ],
    });
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("keeps explicit selections across pages and cancel is local", () => {
    const view = render(workspace(false, [], [choice], [u]));
    fireEvent.click(screen.getByLabelText("Select U01"));
    view.rerender(workspace(false, [], [choice], [u2]));
    fireEvent.click(screen.getByLabelText("Select U02"));
    click("Plan phases (2)");
    click(/Observation.*Protocol/);
    expect(screen.getByText("U01, U02")).toBeVisible();
    set("Planned duration (optional)", "8");
    expect(screen.getByText(/Outside the committed/)).toBeVisible();
    click("Cancel");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("allows operational setup without a Protocol and offers an inclusive end", async () => {
    rpc.mockResolvedValue({ data: { added: 1, kept: 0 } });
    render(workspace(false, [], []));
    click("Plan phases for this unit");
    set("Phase name", "Growth");
    set("Time unit", "Days");
    set("Planned duration (optional)", "3");
    set("Planned start", "2024-04-29");
    expect(screen.getByLabelText("Planned end")).toHaveValue("");
    click("Use 2024-05-01 as end");
    click("Apply 1 phase to 1 unit");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(rpc.mock.calls[0][1].p_phases[0]).toEqual({
      source: "new",
      name: "Growth",
      unit: "Days",
      duration: 3,
      suggested: null,
      start: "2024-04-29",
      end: "2024-05-01",
    });
  });
  it("retains local edits on stale save and sends no actuals with a plan change", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "40001" } });
    render(workspace());
    click("Edit plan");
    set("Planned duration (optional)", "5");
    set("Planned end", "2023-01-01");
    expect(screen.getByRole("button", { name: "Save plan" })).toBeDisabled();
    set("Planned end", "2024-01-05");
    click("Save plan");
    expect(await screen.findByText(/source or unit plan has changed/)).toBeVisible();
    expect(screen.getByLabelText("Planned duration (optional)")).toHaveValue(5);
    expect(rpc.mock.calls[0][1].p_data).toEqual({
      start: "2024-01-01",
      end: "2024-01-05",
      duration: 5,
      unit: "Days",
    });
    expect(refresh).not.toHaveBeenCalled();
  });
  it("requires a reason for a correction and keeps the earlier plan separate", async () => {
    rpc.mockResolvedValue({ data: 3 });
    render(workspace());
    click("Record actual dates");
    set("Actual start", "2024-01-03");
    expect(screen.getByRole("button", { name: "Save actual dates" })).toBeDisabled();
    set("Reason (required)", "Entry correction");
    click("Save actual dates");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(rpc).toHaveBeenCalledExactlyOnceWith("unit_phase_change_v1", {
      p_study_id: "study",
      p_unit_id: id,
      p_phase_id: "abc",
      p_source: "protocol",
      p_revision: 2,
      p_data: { start: "2024-01-03", end: null },
      p_action: "actual",
      p_reason: "Entry correction",
    });
  });
  it("can record the end without explaining an unchanged start", async () => {
    rpc.mockResolvedValue({ data: 3 });
    render(workspace());
    click("Record actual dates");
    set("Actual end", "2024-01-03");
    click("Save actual dates");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(rpc.mock.calls[0][1].p_reason).toBeNull();
  });
  it("exposes history on request and no writes after archival", async () => {
    rpc.mockResolvedValue({ data: [{ ...phase, revision: 1, action: "apply", reason: null }] });
    render(workspace(true));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText("Edit plan")).toBeNull();
    expect(screen.queryByText("Record actual dates")).toBeNull();
    click("View history");
    expect(await screen.findByText(/Revision 1 · Plan added/)).toBeVisible();
    expect(rpc).toHaveBeenCalledExactlyOnceWith("unit_phase_history_v1", {
      p_study_id: "study",
      p_unit_id: id,
      p_source: "protocol",
      p_phase_id: "abc",
      p_before: null,
    });
  });
  it("supports documented removal only before an actual start", async () => {
    rpc.mockResolvedValue({ data: 3 });
    const view = render(workspace());
    expect(screen.queryByText("Remove plan")).toBeNull();
    view.rerender(workspace(false, [{ ...phase, actual_start: null }]));
    click("Remove plan");
    set("Reason (required)", "Wrong selection");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove plan" })[0]);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_action: "remove", p_data: {}, p_reason: "Wrong selection" });
  });
  it("supports a date-only plan without guessing the time unit", async () => {
    rpc.mockResolvedValue({ data: { added: 1, kept: 0 } });
    render(workspace(false, [], []));
    click("Plan phases for this unit");
    set("Phase name", "Observation");
    set("Planned start", "2025-03-01");
    click("Apply 1 phase to 1 unit");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(rpc.mock.calls[0][1].p_phases[0]).toMatchObject({ duration: null, unit: null, start: "2025-03-01" });
  });
  it("passes phase and exact type filters without changing data", () => {
    render(workspace());
    set("Phase activity", "open");
    set("Exact unit type", "Plot");
    click("Search");
    expect(push).toHaveBeenCalledWith("/studies/study/research-units?phase=open&type=Plot");
    expect(rpc).not.toHaveBeenCalled();
  });
});

it("hands off the exact selected unit and adds it to the existing schedule selection without replacing other units",()=>{
  render(workspace());
  expect(screen.getByRole("link",{name:/Schedule or find a task for this unit/})).toHaveAttribute("href",`/studies/study/collection?unit=${id}#task-builder`);
  fireEvent.click(screen.getByLabelText("Select U02"));
  fireEvent.click(screen.getByRole("button",{name:"Add U01 to planning selection"}));
  expect(screen.getByRole("button",{name:"Plan phases (2)"})).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Add U01 to planning selection"}));
  expect(screen.getByRole("button",{name:"Plan phases (2)"})).toBeVisible();
  expect(screen.getByRole("link",{name:"Go to reports without changing selection"})).toHaveAttribute("href","#assessment-scheduling");
  expect(rpc).not.toHaveBeenCalled();
});
