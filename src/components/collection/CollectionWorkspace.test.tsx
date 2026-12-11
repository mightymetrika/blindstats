// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionWorkspace } from "./CollectionWorkspace";
import { PAGE_SIZE, type Definition, type Lists } from "@/lib/collection/model";
import { ResponseFields } from "./ResponseFields";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
const initial: Lists = { units: [], instruments: [], occasions: [], tasks: [{ id: "task", research_id: "P1", occasion: "Baseline", title: "Outcome", instrument_version: 1, revision: 0 }] };
const definition: Definition = { schemaVersion: 1, title: "Outcome", items: [{ id: "score", label: "Score", type: "integer" }] };
afterEach(() => { cleanup(); vi.resetAllMocks(); });
describe("standalone collection personnel", () => {
  it("collapses empty archived instrument development and keeps refresh without redundant pagination", () => {
    render(<CollectionWorkspace studyId="study" archived initial={{...initial,tasks:[]}} initialDrafts={[]} admin/>);
    const development=screen.getByRole("button",{name:"Instrument development"});
    expect(development).toHaveAttribute("aria-expanded","false");
    expect(screen.getByRole("button",{name:"Collection records"})).toHaveAttribute("aria-expanded","true");
    expect(screen.queryByRole("button",{name:"Previous"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Next"})).not.toBeInTheDocument();
    expect(screen.getAllByRole("button",{name:"Refresh"})).toHaveLength(4);
    fireEvent.click(development);
    expect(screen.getByRole("button",{name:"Refresh drafts"})).toBeVisible();
    expect(screen.queryByRole("button",{name:"Next drafts"})).not.toBeInTheDocument();
  });
  it("retains forward and backward navigation for record and draft pages", async () => {
    const units=Array.from({length:PAGE_SIZE+1},(_,i)=>({id:`unit-${i}`,research_id:`P${i}`,unit_type:"participant",parent_id:null}));
    const drafts=Array.from({length:PAGE_SIZE+1},(_,i)=>({instrument_id:`draft-${i}`,title:`Draft ${i}`,base_version:0,revision:1}));
    rpc.mockResolvedValue({data:[],error:null});
    render(<CollectionWorkspace studyId="study" archived initial={{...initial,units}} initialDrafts={drafts} admin/>);
    const section=screen.getByRole("heading",{name:"Research units"}).closest("section")!;
    const controls=within(section);
    expect(controls.getByRole("button",{name:"Previous"})).toBeDisabled();
    fireEvent.click(controls.getByRole("button",{name:"Next"}));
    await waitFor(()=>expect(controls.getByRole("button",{name:"Previous"})).toBeEnabled());
    expect(controls.getByRole("button",{name:"Next"})).toBeDisabled();
    expect(rpc).toHaveBeenCalledWith("collection_list_v1",{p_study_id:"study",p_kind:"units",p_offset:PAGE_SIZE});
    fireEvent.click(screen.getByRole("button",{name:"Next drafts"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Previous drafts"})).toBeEnabled());
    expect(screen.getByRole("button",{name:"Next drafts"})).toBeDisabled();
    expect(rpc).toHaveBeenCalledWith("collection_list_drafts_v1",{p_study_id:"study",p_offset:PAGE_SIZE});
  });
  it("renders only assigned tasks and uses a self-scoped refresh", async () => {
    rpc.mockResolvedValue({ data: initial.tasks, error: null });
    render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin={false}/>);
    expect(screen.queryByRole("heading", { name: "Research units" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Instrument development" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Published instruments" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule collection task" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("collection_my_tasks_v1", { p_study_id: "study", p_offset: 0 }));
  });
  it("opens the pinned instrument without showing task access or history controls", async () => {
    rpc.mockResolvedValue({ data: { id: "task", research_id: "P1", occasion: "Baseline", instrument_id: "instrument", instrument_version: 1, definition, latest_revision: 1, response: { revision: 1, answers: { score: { state: "observed", value: 0 } }, recorded_at: "2026-12-08T00:00:00Z", entry_mode: "study_personnel" } }, error: null });
    render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin={false}/>);
    fireEvent.click(screen.getByRole("button", { name: "Open task" }));
    expect(await screen.findByRole("button", { name: "Record correction" })).toBeInTheDocument();
    expect(screen.getByLabelText("Response state")).toHaveDisplayValue("Observed (default)");
    expect(screen.queryByRole("button", { name: "Manage task access" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enrollment linkage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View response history" })).not.toBeInTheDocument();
  });
  it("resumes a durable draft and saves with its current revision", async () => {
    const saved = { instrument_id: "instrument", base_version: 0, revision: 7, title: "Outcome" };
    rpc.mockImplementation(async (name: string) => ({ data: name === "collection_get_draft_v1" ? { ...saved, definition } : name === "collection_save_draft_v1" ? 8 : [{ ...saved, revision: 8 }], error: null }));
    render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[saved]} admin/>);
    fireEvent.click(screen.getByRole("button", { name: "Resume draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("collection_save_draft_v1", { p_study_id: "study", p_instrument_id: "instrument", p_base_version: 0, p_expected_revision: 7, p_definition: definition }));
  });
  it("commits a reviewed saved response and leaves ordinary collection independent", async () => {
    vi.spyOn(window,"confirm").mockReturnValue(true);
    try {
      const task = { id: "task", research_id: "P1", occasion: "Baseline", instrument_id: "instrument", instrument_version: 1, definition, latest_revision: 1, response: { revision: 1, answers: { score: { state: "observed", value: 0 } }, recorded_at: "2026-12-08T00:00:00Z", entry_mode: "study_personnel" } };
      const status = { mode: "linked", unitType: "participant", occasion: "Baseline", instrument: "Outcome", version: 1, matchesTask: true, strata: ["All"], history: [] };
      rpc.mockImplementation(async (name: string) => ({ data: name === "collection_get_task_v1" ? task : name === "collection_commit_enrollment_v1" ? "decision" : status, error: null }));
      render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin/>);
      expect(rpc).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Open task" }));
      fireEvent.click(await screen.findByRole("button", { name: "Enrollment linkage" }));
      fireEvent.change(await screen.findByLabelText("Eligibility decision"), { target: { value: "eligible" } });
      fireEvent.change(screen.getByLabelText("Committed stratum"), { target: { value: "All" } });
      fireEvent.change(screen.getByLabelText("Eligibility and stratification justification"), { target: { value: "Reviewed synthetic baseline" } });
      fireEvent.change(screen.getByLabelText("Observed value"), { target: { value: "2" } });
      expect(screen.getByRole("button", { name: "Commit enrollment decision" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Observed value"), { target: { value: "0" } });
      fireEvent.click(screen.getByRole("button", { name: "Commit enrollment decision" }));
      await waitFor(() => expect(rpc).toHaveBeenCalledWith("collection_commit_enrollment_v1", { p_study_id: "study", p_task_id: "task", p_expected_revision: 1, p_expected_decision_revision: 0, p_eligible: true, p_stratum_id: "All", p_eligibility_note: "Reviewed synthetic baseline" }));
    } finally { vi.restoreAllMocks(); }
  });
});

describe("collection usability", () => {
  const populated: Lists = { ...initial, instruments: [{ instrument_id: "instrument", version: 1, title: "Outcome" }], occasions: [{ id: "baseline", label: "Baseline" }] };
  it("puts instrument development first in an empty Study and preserves an unsaved draft across collapse", () => {
    render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin/>);
    const development = screen.getByRole("button", { name: "Instrument development" });
    const collection = screen.getByRole("button", { name: "Collection records" });
    expect(development.compareDocumentPosition(collection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(development).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Create instrument" }));
    fireEvent.change(screen.getByLabelText("Instrument title"), { target: { value: "Unsaved title" } });
    fireEvent.click(development);
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    fireEvent.click(development);
    expect(screen.getByLabelText("Instrument title")).toHaveValue("Unsaved title");
    fireEvent.change(screen.getByLabelText("Pseudonymous research ID"), { target: { value: "001" } });
    fireEvent.click(collection);
    expect(screen.queryByRole("heading", { name: "Research units" })).not.toBeInTheDocument();
    fireEvent.click(collection);
    expect(screen.getByLabelText("Pseudonymous research ID")).toHaveValue("001");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("opens a collapsed development section when revising a published version", async () => {
    rpc.mockResolvedValue({ data: { definition }, error: null });
    render(<CollectionWorkspace studyId="study" archived={false} initial={populated} initialDrafts={[]} admin/>);
    const development = screen.getByRole("button", { name: "Instrument development" });
    expect(development).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Create instrument" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revise" }));
    expect(await screen.findByRole("heading", { name: "Revision draft for version 2" })).toBeVisible();
    expect(development).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Instrument title")).toHaveValue("Outcome");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("collection_get_instrument_v1", { p_study_id: "study", p_instrument_id: "instrument", p_version: 1 });
  });
  it("selects exact IDs across search and pagination, combines occasion, and invalidates stale downloads", async () => {
    const units = Array.from({ length: 60 }, (_, i) => ({ id: `unit-${i+1}`, research_id: String(i+1).padStart(3, "0"), unit_type: "participant", parent_id: null }));
    const rows = units.map(u => ({ task_id: `task-${u.id}`, research_id: u.research_id, unit_type: u.unit_type, parent_research_id: null, occasion_id: "baseline", occasion: "Baseline", revision: 0, recorded_at: null, answers: null }));
    rpc.mockImplementation(async (name: string, args: { p_query?: string; p_offset?: number; p_research_ids?: string[] | null; p_occasion_id?: string | null }) => {
      if (name === "collection_search_units_v1") return { data: units.filter(u => u.research_id.includes(args.p_query ?? "")).slice(args.p_offset ?? 0, (args.p_offset ?? 0) + 51), error: null };
      if (name === "collection_export_v2") return { data: { schemaVersion: 1, study_id: "study", instrument_id: "instrument", instrument_version: 1, occasion_id: args.p_occasion_id, research_ids: args.p_research_ids, exported_at: "2026-12-09T00:00:00Z", definition, rows: rows.filter(row => !args.p_research_ids || args.p_research_ids.includes(row.research_id)) }, error: null };
      return { data: null, error: null };
    });
    render(<CollectionWorkspace studyId="study" archived={false} initial={populated} initialDrafts={[]} admin/>);
    fireEvent.click(screen.getByRole("button", { name: "Prepare CSV export" }));
    expect(screen.getByRole("heading", { name: "Filters (optional)" })).toBeVisible();
    expect(screen.queryByLabelText("Search research IDs")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Advanced filters" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "002 · participant" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "004 · participant" }));
    fireEvent.click(screen.getByRole("button", { name: "Next results" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "057 · participant" }));
    expect(screen.getByRole("button", { name: "Remove 002" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Search research IDs"), { target: { value: "010" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "010 · participant" }));
    expect(screen.getByRole("button", { name: "Advanced filters (4 selected)" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(screen.getByLabelText("Collection occasion"), { target: { value: "baseline" } });
    fireEvent.click(screen.getByRole("button", { name: "Advanced filters (4 selected)" }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare snapshot" }));
    expect(await screen.findByText("4 matching assessments · 4 data rows")).toBeVisible();
    expect(rpc).toHaveBeenCalledWith("collection_export_v2", { p_study_id: "study", p_instrument_id: "instrument", p_version: 1, p_occasion_id: "baseline", p_research_ids: ["002", "004", "057", "010"] });
    fireEvent.click(screen.getByRole("button", { name: "Advanced filters (4 selected)" }));
    expect(screen.getByRole("checkbox", { name: "010 · participant" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Remove 057" }));
    expect(screen.queryByRole("button", { name: "Download data CSV" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Prepare snapshot" }));
    expect(await screen.findByText("3 matching assessments · 3 data rows")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.queryByRole("button", { name: "Download data CSV" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Collection occasion")).toHaveValue("");
    expect(screen.getByText("Research units: All research units")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Prepare snapshot" }));
    expect(await screen.findByText("60 matching assessments · 60 data rows")).toBeVisible();
    expect(rpc).toHaveBeenCalledWith("collection_export_v2", { p_study_id: "study", p_instrument_id: "instrument", p_version: 1, p_occasion_id: null, p_research_ids: null });
  });
  it("reports a selected registered unit with no assessments and preserves its selection across a new search", async () => {
    const unit = { id: "unit", research_id: "P001", unit_type: "participant", parent_id: null };
    rpc.mockImplementation(async (name: string, args: { p_query?: string; p_research_ids?: string[] | null }) => ({ data: name === "collection_search_units_v1" ? (args.p_query ? [] : [unit]) : { schemaVersion: 1, study_id: "study", instrument_id: "instrument", instrument_version: 1, occasion_id: null, research_ids: args.p_research_ids, exported_at: "2026-12-09T00:00:00Z", definition, rows: [] }, error: null }));
    render(<CollectionWorkspace studyId="study" archived initial={populated} initialDrafts={[]} admin/>);
    fireEvent.click(screen.getByRole("button", { name: "Prepare CSV export" }));
    fireEvent.click(screen.getByRole("button", { name: "Advanced filters" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "P001 · participant" }));
    fireEvent.change(screen.getByLabelText("Search research IDs"), { target: { value: "missing" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("No matching research units.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Remove P001" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Prepare snapshot" }));
    expect(await screen.findByText("0 matching assessments · 0 data rows")).toBeVisible();
    expect(rpc).toHaveBeenCalledWith("collection_export_v2", { p_study_id: "study", p_instrument_id: "instrument", p_version: 1, p_occasion_id: null, p_research_ids: ["P001"] });
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByRole("button", { name: "Download data CSV" })).not.toBeInTheDocument();
  });
});

it("uses the observed default without recording an answer until a value or missing reason is entered", () => {
  const changed = vi.fn();
  const { rerender } = render(<ResponseFields definition={definition} answers={{}} onChange={changed}/>);
  expect(screen.getByLabelText("Response state")).toHaveDisplayValue("Observed (default)");
  expect(changed).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Observed value"), { target: { value: "3" } });
  expect(changed).toHaveBeenLastCalledWith({ score: { state: "observed", value: 3 } });
  fireEvent.change(screen.getByLabelText("Response state"), { target: { value: "declined" } });
  expect(changed).toHaveBeenLastCalledWith({ score: { state: "missing", reason: "declined" } });
  rerender(<ResponseFields definition={definition} answers={{ score: { state: "missing", reason: "declined" } }} onChange={changed}/>);
  expect(screen.queryByLabelText("Observed value")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Response state"), { target: { value: "observed" } });
  expect(changed).toHaveBeenLastCalledWith({});
});
