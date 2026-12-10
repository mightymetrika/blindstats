import { answerFor, parseDefinition, validateAnswers, type Answers, type Definition } from "./model";

export type ExportSnapshot = {
  schemaVersion: 1; study_id: string; instrument_id: string; instrument_version: number;
  occasion_id: string | null; research_prefix?: string | null; research_ids?: string[] | null; exported_at: string; definition: Definition;
  assignment_workflow_id?: string;
  rows: { assignment_unit_research_id?: string | null; task_id: string; research_id: string; unit_type: string; parent_research_id: string | null;
    occasion_id: string; occasion: string; revision: number; answers: Answers | null; recorded_at: string | null }[];
};
type Cell = string | number | null;
// Spreadsheet formula protection applies only to textual cells, including
// leading whitespace/control characters. The JSON snapshot retains exact text.
export function csvCell(value: Cell): string {
  if (value === null) return '""';
  if (typeof value === "number") return String(value);
  const safe = /^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
function csv(rows: Cell[][]): string { return rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n"; }
export function buildCollectionExport(snapshot: ExportSnapshot) {
  if (snapshot.schemaVersion !== 1 || !Number.isSafeInteger(snapshot.instrument_version) || snapshot.instrument_version < 1 || !Array.isArray(snapshot.rows)) throw new Error("Invalid collection snapshot.");
  if (snapshot.research_ids !== undefined && snapshot.research_ids !== null) {
    const ids = snapshot.research_ids;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 || ids.some(id => typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(id)) || new Set(ids).size !== ids.length) throw new Error("Invalid research unit filter in snapshot.");
    const selected = new Set(ids);
    if (snapshot.rows.some(row => !selected.has(row.research_id))) throw new Error("Snapshot contains an unselected research unit.");
  }
  const definition = parseDefinition(snapshot.definition);
  const data: Cell[][] = [["task_id", "research_id", "unit_type", "parent_research_id", "occasion_id", "occasion", "instrument_id", "instrument_version", "response_revision", "recorded_at", "variable_id", "response_state", "missing_reason", "value", "option_ids_json"]];
  const integrated = snapshot.assignment_workflow_id !== undefined;
  if (integrated) {
    if (!snapshot.assignment_workflow_id || snapshot.rows.some(r => r.assignment_unit_research_id === undefined || (r.assignment_unit_research_id !== null && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(r.assignment_unit_research_id)))) throw new Error("Invalid assignment linkage in snapshot.");
    data[0].push("assignment_unit_research_id");
  }
  const codebook: Cell[][] = [["instrument_id", "instrument_version", "instrument_title", "item_order", "variable_id", "wording", "type", "option_order", "option_id", "option_label", "option_code"]];
  for (const [i, item] of definition.items.entries()) {
    const prefix: Cell[] = [snapshot.instrument_id, snapshot.instrument_version, definition.title, i + 1, item.id, item.label, item.type];
    if (item.options) item.options.forEach((option, j) => codebook.push([...prefix, j + 1, option.id, option.label, option.code]));
    else codebook.push([...prefix, null, null, null, null]);
  }
  for (const row of snapshot.rows) {
    if (!Number.isSafeInteger(row.revision) || row.revision < 0 || (row.revision === 0) !== (row.answers === null)) throw new Error("Invalid response revision in snapshot.");
    if (row.answers) validateAnswers(definition, row.answers);
    for (const item of definition.items) {
      const a = row.answers && answerFor(row.answers, item.id);
      let value: Cell = null, ids: Cell = null;
      if (a?.state === "observed") {
        if (item.type === "single_choice") {
          value = item.options!.find(o => o.id === a.value)!.code;
          ids = JSON.stringify([a.value]);
        } else if (item.type === "multiple_choice") {
          const selected = a.value as string[];
          value = JSON.stringify(item.options!.filter(o => selected.includes(o.id)).map(o => o.code));
          ids = JSON.stringify(item.options!.filter(o => selected.includes(o.id)).map(o => o.id));
        } else value = a.value as string | number;
      }
      data.push([row.task_id, row.research_id, row.unit_type, row.parent_research_id, row.occasion_id, row.occasion, snapshot.instrument_id, snapshot.instrument_version, row.revision, row.recorded_at, item.id, a ? a.state : "not_recorded", a?.state === "missing" ? a.reason : null, value, ids, ...(integrated ? [row.assignment_unit_research_id ?? null] : [])]);
    }
  }
  return { dataCsv: csv(data), codebookCsv: csv(codebook), snapshotJson: JSON.stringify(snapshot, null, 2) + "\n", assignmentWorkflowId: snapshot.assignment_workflow_id ?? null };
}
