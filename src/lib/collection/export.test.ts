import { describe, expect, it } from "vitest";
import { buildCollectionExport, csvCell, type ExportSnapshot } from "./export";
const snapshot: ExportSnapshot = {
  schemaVersion: 1, study_id: "study", instrument_id: "instrument", instrument_version: 2, occasion_id: null, exported_at: "2026-12-08T00:00:00Z",
  definition: { schemaVersion: 1, title: "Outcome", items: [
    { id: "score", label: "Score", type: "integer" },
    { id: "choice", label: "Choice", type: "single_choice", options: [{ id: "a", label: "A", code: 0 }, { id: "b", label: "B", code: 1 }] },
    { id: "tags", label: "Tags", type: "multiple_choice", options: [{ id: "x", label: "X", code: -1 }, { id: "y", label: "Y", code: 2 }] },
    { id: "note", label: "Note", type: "text" },
  ] },
  rows: [
    { task_id: "task1", research_id: "p1", unit_type: "student", parent_research_id: "school1", occasion_id: "o1", occasion: "Baseline", revision: 2, recorded_at: "2026-12-08T00:00:00Z", answers: { score: { state: "observed", value: 0 }, choice: { state: "observed", value: "a" }, tags: { state: "observed", value: ["y", "x"] }, note: { state: "missing", reason: "declined" } } },
    { task_id: "task2", research_id: "p1", unit_type: "student", parent_research_id: "school1", occasion_id: "o2", occasion: "Follow-up", revision: 0, recorded_at: null, answers: null },
  ],
};
describe("collection snapshot exports", () => {
  it("retains unit hierarchy, version, exact revision and unrecorded assessments", () => {
    const output = buildCollectionExport(snapshot);
    expect(output.dataCsv).toContain('"task1","p1","student","school1","o1","Baseline","instrument",2,2,');
    expect(output.dataCsv.match(/"not_recorded"/g)).toHaveLength(4);
    expect(JSON.parse(output.snapshotJson)).toEqual(snapshot);
  });
  it("distinguishes zero from missing and encodes choice codes deterministically", () => {
    const output = buildCollectionExport(snapshot);
    expect(output.dataCsv).toContain('"score","observed","",0,""');
    expect(output.dataCsv).toContain('"choice","observed","",0,"[""a""]"');
    expect(output.dataCsv).toContain('"tags","observed","","[-1,2]","[""x"",""y""]"');
    expect(output.dataCsv).toContain('"note","missing","declined","",""');
    expect(output.codebookCsv).toContain('"choice","Choice","single_choice",1,"a","A",0');
  });
  it("quotes embedded delimiters and protects formula-like text without changing numeric negatives", () => {
    expect(csvCell('x,"y"\nnext')).toBe('"x,""y""\nnext"');
    expect(csvCell(" =1+1")).toBe('"\' =1+1"');
    expect(csvCell(-1)).toBe("-1");
    expect(csvCell("\tfoo")).toBe('"\'\tfoo"');
  });
  it("rejects malformed snapshot revisions and answers", () => {
    const invalid = structuredClone(snapshot); invalid.rows[0].revision = 0;
    expect(() => buildCollectionExport(invalid)).toThrow();
    const wrong = structuredClone(snapshot); wrong.rows[0].answers!.score = { state: "observed", value: 0.5 };
    expect(() => buildCollectionExport(wrong)).toThrow();
  });
  it("can reproduce identical CSV files from the saved snapshot", () => {
    const output = buildCollectionExport(snapshot);
    expect(buildCollectionExport(JSON.parse(output.snapshotJson))).toEqual(output);
  });
  it("retains the exact selected research IDs, including units without assessments", () => {
    const filtered = { ...snapshot, research_ids: ["p1", "p4"] };
    const output = buildCollectionExport(filtered);
    expect(JSON.parse(output.snapshotJson).research_ids).toEqual(["p1", "p4"]);
    expect(output.dataCsv).toBe(buildCollectionExport(snapshot).dataCsv);
    expect(buildCollectionExport(JSON.parse(output.snapshotJson))).toEqual(output);
    expect(() => buildCollectionExport({ ...filtered, research_ids: ["p4"] })).toThrow("unselected research unit");
    expect(() => buildCollectionExport({ ...filtered, research_ids: [] })).toThrow("Invalid research unit filter");
    expect(() => buildCollectionExport({ ...filtered, research_ids: ["p1", "p1"] })).toThrow("Invalid research unit filter");
    expect(() => buildCollectionExport({ ...filtered, research_ids: ["p1", "bad id"] })).toThrow("Invalid research unit filter");
    expect(buildCollectionExport({ ...filtered, research_ids: null }).dataCsv).toBe(output.dataCsv);
  });
  it("adds the shared assignment join key only for linked snapshots, without allocations", () => {
    const linked = { ...snapshot, assignment_workflow_id: "workflow", rows: snapshot.rows.map(r => ({ ...r, assignment_unit_research_id: "school1" })) };
    const output = buildCollectionExport(linked);
    expect(output.dataCsv.split("\r\n")[0]).toMatch(/,"assignment_unit_research_id"$/);
    expect(output.dataCsv.split("\r\n")[1]).toMatch(/,"school1"$/);
    expect(output.dataCsv).not.toContain('"allocation"');
    expect(buildCollectionExport(snapshot).dataCsv).not.toContain('"assignment_unit_research_id"');
    expect(() => buildCollectionExport({ ...snapshot, assignment_workflow_id: "workflow" })).toThrow();
    expect(buildCollectionExport(JSON.parse(output.snapshotJson))).toEqual(output);
  });
});
