// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within, fireEvent } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { parseFilters, type Overview } from "@/lib/research-units/model";
import { ResearchUnitsWorkspace } from "./ResearchUnitsWorkspace";

const { rpc, refresh } = vi.hoisted(() => ({ rpc: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const catalog = ["Initial window", "Follow-up window"].map((name, i) => ({
  name, key: "1:" + i, position: i + 1, version: 1,
}));
function workspace(saved: boolean, focus = "") {
  const units = ["A", "B"].map(id => ({
    id, research_id: id, parent_id: null, parent_research_id: null, unit_type: "Sample",
    created_at: "2026-01-01", scheduled_count: id === "A" || saved ? 1 : 0, recorded_count: 0,
  }));
  const overview: Overview = {
    units, matched: 2, selected: units[1], tasks: [],
    totals: { units: 2, scheduled: saved ? 2 : 1, recorded: 0 },
    phases: { catalog, entries: [], choices: [], types: ["Sample"], version: 1, parentName: null,
      withPlans: 2, withOpen: 1, withEnds: 0 },
  };
  return <ResearchUnitsWorkspace studyId="study" archived={false} overview={overview}
    filters={{ ...parseFilters({}), unit: "B", focus }} recommendations={null} />;
}
it("masks stale new-task activity until the refreshed registry catches up", async () => {
  const view = render(workspace(false));
  const options = {
    rules: [{ id: "r", version: 1, name: "Check", phaseName: "Follow-up window", anchor: "Actual start", days: 2 }],
    occasions: [{ id: "o", label: "Check" }], instruments: [{ id: "i", title: "Scale", version: 1 }],
  };
  const review = { spec: { version: 1 }, occasion: "Check", instrument: "Scale", rows: [
    { unit: "A", name: "A", action: "Use existing task", date: "2026-01-12" },
    { unit: "B", name: "B", action: "New task", date: null },
  ] };
  rpc.mockResolvedValueOnce({ data: options }).mockResolvedValueOnce({ data: review })
    .mockResolvedValueOnce({ data: 2 }).mockResolvedValueOnce({ data: options })
    .mockResolvedValueOnce({ data: { ...review, rows: review.rows.map(r => ({ ...r, action: "Already planned" })) } });
  fireEvent.click(screen.getByLabelText("Select all units on this page"));
  async function preview() {
    fireEvent.click(screen.getByText("Schedule assessments (2)"));
    await screen.findByText("Choose occasion");
    for (const [name, value] of [["Collection occasion", "o"], ["Published instrument", "i:1"], ["Timing", "r"]])
      fireEvent.change(screen.getByLabelText(name), { target: { value } });
    fireEvent.click(screen.getByText("Preview schedule"));
  }
  await preview();
  fireEvent.click(await screen.findByText("Save schedule (2)"));
  await screen.findByText("2 assessments saved · 1 dated · 1 awaiting a date");
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole("table")).getByText("Updating assessment activity…")).toBeInTheDocument();
  expect(screen.queryByText("No collection tasks", {selector:"td,p"})).toBeNull();
  expect(screen.getByText("0 of 1 existing task with a response")).toBeInTheDocument();
  view.rerender(workspace(false));
  expect(screen.getAllByText("Updating assessment activity…")).toHaveLength(2);
  view.rerender(workspace(true));
  expect(screen.queryByText("Updating assessment activity…")).toBeNull();
  expect(screen.getAllByText("0 of 1 existing task with a response")).toHaveLength(3);
  await preview();
  expect(await screen.findByText("Save schedule (0)")).toBeDisabled();
  expect(screen.getAllByText("Already planned")).toHaveLength(2);
  expect(rpc.mock.calls.filter(c => c[0] === "assessment_apply_v1")).toHaveLength(1);
});
it("keeps the full applied comparison separate from scheduling", () => {
  const view = render(workspace(false));
  for (const entry of catalog) {
    view.rerender(workspace(false, entry.key));
    expect(screen.getByLabelText("Saved phase for comparison")).toHaveValue(entry.key);
    expect(screen.getByText("Comparing " + entry.name + " · Protocol v1 entry " + entry.position)).toBeInTheDocument();
  }
  view.rerender(workspace(false));
  expect(screen.queryByText(/^Comparing /)).toBeNull();
  expect(screen.getByText(/Phase comparison changes the registry view only/)).toBeInTheDocument();
  expect(rpc).not.toHaveBeenCalled();
});
