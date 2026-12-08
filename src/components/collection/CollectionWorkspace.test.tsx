// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionWorkspace } from "./CollectionWorkspace";
import type { Lists } from "@/lib/collection/model";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
const initial: Lists = { units: [], instruments: [], occasions: [], tasks: [{ id: "task", research_id: "P1", occasion: "Baseline", title: "Outcome", instrument_version: 1, revision: 0 }] };
const definition = { schemaVersion: 1, title: "Outcome", items: [{ id: "score", label: "Score", type: "integer" }] };
afterEach(() => { cleanup(); vi.resetAllMocks(); });
describe("standalone collection personnel", () => {
  it("renders only assigned tasks and uses a self-scoped refresh", async () => {
    rpc.mockResolvedValue({ data: initial.tasks, error: null });
    render(<CollectionWorkspace studyId="study" archived={false} initial={initial} initialDrafts={[]} admin={false}/>);
    expect(screen.queryByRole("heading", { name: "Research units" })).not.toBeInTheDocument();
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
