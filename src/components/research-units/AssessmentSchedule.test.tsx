// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { AssessmentSchedule } from "./AssessmentSchedule";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
afterEach(() => {
  cleanup();
  rpc.mockReset();
});
function setup(archived = false) {
  render(
    <AssessmentSchedule
      units={archived ? [] : ["u"]}
      studyId="s"
      archived={archived}
      setOpen={vi.fn()}
      refresh={vi.fn()}
    />,
  );
}
const report = {
  today: "2026-01-01",
  rows: [
    {
      task: "t",
      name: "U1",
      recorded: false,
      revision: 1,
      original: null,
      due: null,
      version: 1,
      occasion: "Visit",
      instrument: "Checklist",
      basis: null,
    },
  ],
};
it("sends only reviewed choices on explicit save", async () => {
  const data = {
    rules: [
      {
        id: "r",
        version: 3,
        name: "Visit",
        phaseName: "Phase",
        anchor: "Actual end",
        days: 1,
      },
    ],
    occasions: [{ id: "o", label: "Visit" }],
    instruments: [{ id: "i", title: "Scale", version: 2 }],
  };
  const review = {
    spec: { version: 2 },
    occasion: "Visit",
    instrument: "Scale",
    rows: [{ unit: "u", name: "U1", action: "Use existing task", date: null }],
  };
  rpc
    .mockResolvedValueOnce({ data })
    .mockResolvedValueOnce({ data: review })
    .mockResolvedValueOnce({ data: 1 });
  setup();
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(/Schedule assessments/));
  await screen.findByText("Choose occasion");
  for (const [name, value] of [
    ["Collection occasion", "o"],
    ["Published instrument", "i:2"],
    ["Timing", "r"],
  ])
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  fireEvent.click(screen.getByText("Preview schedule"));
  await screen.findByText("Awaiting phase date");
  expect(rpc.mock.calls.map((c) => c[0])).toEqual([
    "assessment_options_v1",
    "assessment_preview_v1",
  ]);
  expect(rpc.mock.calls[1][1].p_spec).toEqual({
    rule: "r",
    protocol: 3,
    instrument: "i",
    version: 2,
    date: null,
    occasion: "o",
  });
  fireEvent.click(screen.getByText(/Save schedule/));
  await screen.findByText(/Scheduled 1/);
  expect(rpc).toHaveBeenLastCalledWith("assessment_apply_v1", {
    p_study_id: "s",
    p_units: ["u"],
    p_review: review,
  });
});
it("preserves a rejected date edit", async () => {
  rpc
    .mockResolvedValueOnce({ data: report })
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ error: { code: "40001" } });
  setup();
  fireEvent.click(screen.getByText(/Assessment report/));
  fireEvent.click(await screen.findByText("Dates & history"));
  fireEvent.change(await screen.findByLabelText("New target"), {
    target: { value: "2026-02-02" },
  });
  fireEvent.change(screen.getByLabelText("Reason for date"), {
    target: { value: "rescheduled" },
  });
  fireEvent.click(screen.getByText("Save target"));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Reason for date")).toHaveValue("rescheduled");
  expect(rpc.mock.calls[2][1]).toMatchObject({
    p_task: "t",
    p_revision: 1,
    p_basis: null,
  });
});
it("keeps history readable in archives", async () => {
  rpc
    .mockResolvedValueOnce({ data: report })
    .mockResolvedValueOnce({ data: [] });
  setup(true);
  expect(screen.queryByText(/Schedule assessments/)).toBeNull();
  fireEvent.click(screen.getByText(/Assessment report/));
  fireEvent.click(await screen.findByText("Dates & history"));
  await screen.findByText("Date history");
  expect(screen.queryByText("Save target")).toBeNull();
});
it("rechecks permission before download", async () => {
  rpc
    .mockResolvedValueOnce({ data: report })
    .mockResolvedValueOnce({ error: { code: "42501" } });
  setup();
  fireEvent.click(screen.getByText(/Assessment report/));
  fireEvent.click(await screen.findByText(/Download JSON/));
  await screen.findByRole("alert");
  expect(screen.queryByText(/Download JSON/)).toBeNull();
  expect(rpc.mock.calls.map((c) => c[0])).toEqual([
    "assessment_report_v1",
    "assessment_report_v1",
  ]);
});
