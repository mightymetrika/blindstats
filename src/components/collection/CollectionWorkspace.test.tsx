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
  it("opens an explicitly requested existing task even when not on the initial task page", () => {
    render(<CollectionWorkspace studyId="study" archived={false} initial={{...initial,tasks:[]}} initialDrafts={[]} admin initialTask={{id:"requested",research_id:"P99",occasion:"Follow-up",instrument_id:"instrument",instrument_version:1,definition,latest_revision:0,response:null}}/>);
    expect(screen.getByRole("heading",{name:"P99 — Follow-up: Outcome v1"})).toBeVisible();
    expect(screen.getByRole("button",{name:"Record response"})).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("keeps the idle live region mounted without a grid track and shows working and error feedback", async () => {
    let finish!: (value:unknown)=>void;
    rpc.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const {container}=render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin={false}/>);
    const region=container.querySelector('[aria-live="polite"]')!;
    expect(region).toHaveClass("sr-only"); expect(within(region as HTMLElement).getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button",{name:"Refresh"}));
    await waitFor(()=>expect(within(region as HTMLElement).getByRole("status")).toHaveTextContent("Working…"));
    expect(region).toHaveClass("sticky","top-0"); expect(region).not.toHaveClass("sr-only");
    finish({data:null,error:{code:"42501"}});
    await waitFor(()=>expect(within(region as HTMLElement).getByRole("alert")).toHaveTextContent("Collection access denied"));
    expect(region).toHaveClass("sticky");
    rpc.mockResolvedValueOnce({data:initial.tasks,error:null});
    fireEvent.click(screen.getByRole("button",{name:"Refresh"}));
    await waitFor(()=>expect(region).toHaveClass("sr-only"));
    expect(container.querySelector('[aria-live="polite"]')).toBe(region);
  });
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
    expect(screen.queryByRole("button", { name: "Find or create task" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("collection_my_tasks_v1", { p_study_id: "study", p_offset: 0 }));
  });
  it("opens the pinned instrument without showing task access or history controls", async () => {
    rpc.mockResolvedValue({ data: { id: "task", research_id: "P1", occasion: "Baseline", instrument_id: "instrument", instrument_version: 1, definition, latest_revision: 1, response: { revision: 1, answers: { score: { state: "observed", value: 0 } }, recorded_at: "2026-12-08T00:00:00Z", entry_mode: "study_personnel" } }, error: null });
    render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin={false}/>);
    fireEvent.click(screen.getByRole("button", { name: "Open task" }));
    expect(await screen.findByRole("button", { name: "Record correction" })).toBeInTheDocument();
    const reason=screen.getByLabelText("Reason for correction");
    expect(screen.queryByText(/Unsaved correction/)).toBeNull();
    fireEvent.change(reason,{target:{value:"Check score"}});
    expect(screen.getByText(/Unsaved correction/)).toHaveTextContent("Revision 1 is still the recorded response");
    const back=screen.getByRole("link",{name:/Current task/});
    expect(back).toHaveAttribute("href","#collection-task");
    fireEvent.click(back);
    const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button",{name:"Close task"}));
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
    expect(reason).toHaveValue("Check score");
    expect(rpc).toHaveBeenCalledTimes(1);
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

describe("prospective Protocol recommendations", () => {
  const committed = { source: {kind:"committed" as const,version:2}, unitTypes:["Participant"], occasionLabels:["Baseline"], instrumentTitles:["Outcome from Protocol"] };
  const multiple = { source: {kind:"draft" as const,revision:8,baseVersion:2}, unitTypes:["Participant","School"], occasionLabels:["Baseline","Follow-up"], instrumentTitles:["Outcome","Survey"] };
  const props = { studyId:"study", archived:false, initial, initialDrafts:[], admin:true };
  const recommendations = (target:string) => screen.getByLabelText(`Protocol recommendations for ${target}`);
  it("keeps the same editable controls and disabled selectors with no Protocol source", () => {
    render(<CollectionWorkspace {...props}/>);
    expect(screen.getByLabelText("Unit type")).toHaveValue("");
    expect(screen.getByLabelText("Occasion label")).toHaveValue("");
    expect(recommendations("unit type")).toBeDisabled(); expect(recommendations("occasion label")).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Create instrument"}));
    expect(screen.getByLabelText("Instrument title")).toHaveValue(""); expect(recommendations("instrument title")).toBeDisabled(); expect(rpc).not.toHaveBeenCalled();
  });
  it("initializes one unit type and new instrument title but only suggests occasions; no writes", () => {
    render(<CollectionWorkspace {...props} protocolDefaults={committed}/>);
    expect(screen.getByLabelText("Unit type")).toHaveValue("Participant");
    expect(screen.getByLabelText("Pseudonymous research ID")).toHaveValue("");
    expect(screen.getByLabelText("Occasion label")).toHaveValue("");
    expect(screen.getAllByText("Protocol recommendations · Protocol version 2")).toHaveLength(2);
    fireEvent.change(recommendations("occasion label"),{target:{value:"Baseline"}});
    expect(screen.getByLabelText("Occasion label")).toHaveValue("Baseline");
    fireEvent.click(screen.getByRole("button",{name:"Create instrument"}));
    expect(screen.getByLabelText("Instrument title")).toHaveValue("Outcome from Protocol");
    expect(screen.getByLabelText("Variable identifier")).toHaveValue("item_1");
    expect(screen.getByLabelText("Question or field wording")).toHaveValue("");
    expect(screen.getByLabelText("Response type")).toHaveValue("text");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("offers multiple choices and never overwrites manual edits on rerender", () => {
    const {rerender}=render(<CollectionWorkspace {...props} protocolDefaults={multiple}/>);
    expect(screen.getByLabelText("Unit type")).toHaveValue("");
    fireEvent.change(recommendations("unit type"),{target:{value:"School"}});
    expect(screen.getByLabelText("Unit type")).toHaveValue("School");
    fireEvent.change(screen.getByLabelText("Unit type"),{target:{value:"Specimen"}});
    fireEvent.change(recommendations("occasion label"),{target:{value:"Follow-up"}});
    fireEvent.change(screen.getByLabelText("Occasion label"),{target:{value:"Custom visit"}});
    fireEvent.click(screen.getByRole("button",{name:"Create instrument"}));
    expect(screen.getByLabelText("Instrument title")).toHaveValue("");
    fireEvent.change(recommendations("instrument title"),{target:{value:"Survey"}});
    expect(screen.getByLabelText("Instrument title")).toHaveValue("Survey");
    fireEvent.change(screen.getByLabelText("Instrument title"),{target:{value:"Custom title"}});
    expect(screen.getAllByText("Protocol recommendations · Saved Protocol draft · Revision 8")).toHaveLength(3);
    rerender(<CollectionWorkspace {...props} protocolDefaults={committed}/>);
    expect(screen.getByLabelText("Unit type")).toHaveValue("Specimen");
    expect(screen.getByLabelText("Occasion label")).toHaveValue("Custom visit");
    expect(screen.getByLabelText("Instrument title")).toHaveValue("Custom title");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses ordinary explicit writes, resets unit type to the single default and clears occasion label", async () => {
    rpc.mockImplementation(async(name:string)=>({data:name==="collection_list_v1"?[]:"created",error:null}));
    render(<CollectionWorkspace {...props} protocolDefaults={committed}/>);
    fireEvent.change(screen.getByLabelText("Pseudonymous research ID"),{target:{value:"SYN-1"}});
    fireEvent.change(screen.getByLabelText("Unit type"),{target:{value:"Custom"}});
    fireEvent.click(screen.getByRole("button",{name:"Register research unit"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Research unit registered."));
    expect(rpc).toHaveBeenCalledWith("collection_register_unit_v1",{p_study_id:"study",p_research_id:"SYN-1",p_unit_type:"Custom",p_parent_id:null});
    expect(screen.getByLabelText("Unit type")).toHaveValue("Participant");
    fireEvent.change(recommendations("occasion label"),{target:{value:"Baseline"}});
    fireEvent.click(screen.getByRole("button",{name:"Create occasion"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Collection occasion created."));
    expect(rpc).toHaveBeenCalledWith("collection_create_occasion_v1",{p_study_id:"study",p_label:"Baseline"});
    expect(screen.getByLabelText("Occasion label")).toHaveValue("");
  });
  it("does not offer title recommendations or overwrite a resumed saved draft", async () => {
    const saved={instrument_id:"instrument",base_version:0,revision:7,title:"Outcome"};
    rpc.mockResolvedValue({data:{...saved,definition},error:null});
    render(<CollectionWorkspace {...props} initialDrafts={[saved]} protocolDefaults={committed}/>);
    fireEvent.click(screen.getByRole("button",{name:"Resume draft"}));
    expect(await screen.findByLabelText("Instrument title")).toHaveValue("Outcome");
    expect(screen.queryByLabelText("Protocol recommendations for instrument title")).not.toBeInTheDocument();
  });
  it("does not offer title recommendations or overwrite a published revision", async () => {
    rpc.mockResolvedValue({data:{definition},error:null});
    render(<CollectionWorkspace {...props} initial={{...initial,instruments:[{instrument_id:"instrument",version:1,title:"Outcome"}]}} protocolDefaults={committed}/>);
    fireEvent.click(screen.getByRole("button",{name:"Revise"}));
    expect(await screen.findByLabelText("Instrument title")).toHaveValue("Outcome");
    expect(screen.queryByLabelText("Protocol recommendations for instrument title")).not.toBeInTheDocument();
  });
  it.each([{archived:true,admin:true},{archived:false,admin:false}])("never renders recommendations in read-only or personnel forms %j", options=>{
    render(<CollectionWorkspace {...props} {...options} protocolDefaults={committed}/>);
    expect(screen.queryByLabelText("Protocol recommendations for unit type")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Protocol recommendations for occasion label")).not.toBeInTheDocument();
  });
});

describe("v65 task-centered Collection", () => {
  const unit = {id:"u1",research_id:"P001",unit_type:"participant",parent_id:null};
  const pinned = {instrument_id:"i1",version:2,title:"Outcome"};
  const occasion = {id:"o1",label:"Follow-up"};
  const task = {id:"t1",research_id:"P001",occasion:"Follow-up",title:"Outcome",instrument_version:2,revision:1};
  const populated:Lists = {units:[unit],instruments:[pinned],occasions:[occasion],tasks:[task,{...task,id:"t2",research_id:"P002",revision:0}]};
  it("prefills only the handed-off unit and sends one exact scheduling request on explicit action",async()=>{
    rpc.mockImplementation(async (name:string)=>({data:name==="collection_schedule_v1"?"t1":name==="collection_list_v1"?populated.tasks:{id:"t1",research_id:"P001",occasion:"Follow-up",instrument_id:"i1",instrument_version:2,definition,latest_revision:1,response:{revision:1,answers:{},recorded_at:"2026-12-20",entry_mode:"study_personnel"}},error:null}));
    render(<CollectionWorkspace studyId="study" archived={false} initial={populated} initialDrafts={[]} admin initialUnit={unit} canReviewSchedule/>);
    expect(screen.getByLabelText("Research unit")).toHaveValue("u1");
    expect(screen.getByText(/1 collection task · 1 recorded · 0 without a response/)).toBeVisible();
    expect(screen.getByRole("link",{name:/Review selected unit phases/})).toHaveAttribute("href","/studies/study/research-units?unit=u1#unit-overview");
    expect(screen.getByRole("button",{name:"Find or create task"})).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Published instrument"),{target:{value:"i1:2"}});
    fireEvent.change(screen.getByLabelText("Task occasion"),{target:{value:"o1"}});
    expect(rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Find or create task"}));
    expect(await screen.findByRole("heading",{name:"P001 — Follow-up: Outcome v2"})).toBeVisible();
    expect(rpc.mock.calls.filter(c=>c[0]==="collection_schedule_v1")).toEqual([["collection_schedule_v1",{p_study_id:"study",p_unit_id:"u1",p_occasion_id:"o1",p_instrument_id:"i1",p_version:2}]]);
    fireEvent.change(screen.getByLabelText("Reason for correction"),{target:{value:"Unsaved reason"}});
    const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button",{name:"Find or create task"}));
    expect(confirm).toHaveBeenCalledOnce();confirm.mockRestore();
    expect(screen.getByLabelText("Reason for correction")).toHaveValue("Unsaved reason");
    expect(rpc.mock.calls.filter(c=>c[0]==="collection_schedule_v1")).toHaveLength(1);
  });
  it("keeps exact selection during pagination and retains all existing row shortcuts",async()=>{
    const others=Array.from({length:PAGE_SIZE},(_,i)=>({...unit,id:"other"+i,research_id:"Other "+i}));
    rpc.mockResolvedValue({data:[{...unit,id:"u2",research_id:"P002"}],error:null});
    render(<CollectionWorkspace studyId="study" archived={false} initial={{...populated,units:[unit,...others]}} initialDrafts={[]} admin/>);
    fireEvent.change(screen.getByLabelText("Research unit"),{target:{value:"u1"}});
    fireEvent.click(screen.getByRole("button",{name:"Next research unit choices"}));
    await waitFor(()=>expect(screen.getByRole("option",{name:"P002 · participant"})).toBeVisible());
    expect(screen.getByLabelText("Research unit")).toHaveValue("u1");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("collection_list_v1",{p_study_id:"study",p_kind:"units",p_offset:PAGE_SIZE});
    expect(screen.getAllByRole("button",{name:"Select for task"})).toHaveLength(3);
  });
  it("preserves scope and read-only limits, and makes published versions reachable",()=>{
    const {rerender}=render(<CollectionWorkspace studyId="study" archived initial={populated} initialDrafts={[]} admin canReviewSchedule/>);
    fireEvent.click(screen.getByRole("button",{name:"Collection records"}));
    fireEvent.click(screen.getByRole("button",{name:"Browse published versions"}));
    expect(screen.getByRole("heading",{name:"Published instruments"})).toBeVisible();
    expect(screen.queryByRole("button",{name:"Find or create task"})).toBeNull();
    expect(screen.getByText(/2 collection tasks · 1 recorded · 1 without a response/)).toBeVisible();
    rerender(<CollectionWorkspace studyId="study" archived={false} initial={{...populated,tasks:[task]}} initialDrafts={[]} admin={false}/>);
    expect(screen.queryByRole("link",{name:/Review assessment plans/})).toBeNull();
    expect(screen.queryByLabelText("Research unit")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("Published instrument consultation", () => {
  const version = { instrument_id: "survey", version: 1, title: "Visit" };
  const published = { ...version, definition: {schemaVersion:1,title:"Visit",items:[
    {id:"attend",label:"Attended?",type:"single_choice",options:[{id:"yes",label:"Yes",code:1},{id:"no",label:"No",code:0}]}
  ]}};
  it.each([true,false])("reads the pinned version and codes without starting a revision, archived=%s", async archived => {
    rpc.mockResolvedValue({data:published,error:null});
    render(<CollectionWorkspace studyId="study" archived={archived} initial={{...initial,instruments:[version]}} initialDrafts={[]} admin/>);
    fireEvent.click(screen.getByRole("button",{name:"View published instrument"}));
    expect(await screen.findByRole("heading",{name:"Visit v1 · Read only"})).toBeVisible();
    expect(screen.getByText("Attended?")).toBeVisible();
    expect(screen.getByText("No · no · Code: 0")).toBeVisible();
    expect(screen.queryByLabelText("Instrument title")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Close published view"}));
    expect(screen.queryByText("Attended?")).toBeNull();
    expect(rpc).toHaveBeenCalledExactlyOnceWith("collection_get_instrument_v1",{p_study_id:"study",p_instrument_id:"survey",p_version:1});
  });
  it("rejects a mismatched version",async()=>{
    rpc.mockResolvedValue({data:{...published,version:2},error:null});
    render(<CollectionWorkspace studyId="study" archived initial={{...initial,instruments:[version]}} initialDrafts={[]} admin/>);
    fireEvent.click(screen.getByRole("button",{name:"View published instrument"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not verify");
    expect(screen.queryByText("Attended?")).toBeNull();
  });
});
