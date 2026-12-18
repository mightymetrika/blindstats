import { units } from "../protocol/phase-duration";

export const phaseFilters = {
  all: "All phase activity",
  none: "No phase plan",
  planned: "Has a phase plan",
  open: "Start without end",
  ended: "Has a recorded end",
  undated: "Has an undated plan",
};
export type PhaseFilter = keyof typeof phaseFilters;
export type Rule = { unit?: string; fixed?: number; min?: number; max?: number; suggested?: number };
export type Choice = {
  source: "protocol" | "local";
  phase_id: string;
  source_version: number | null;
  name: string;
  rule: Rule;
  position_index: number;
};
export type Snapshot = {
  revision: number;
  duration: number | null;
  planned_start: string | null;
  planned_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  recorded_at: string;
};
export type Phase = Choice & Snapshot & { unit_id: string; time_unit: string | null; removed: boolean };
export type HistoryItem = Snapshot & {
  time_unit: string | null;
  action: "apply" | "plan" | "actual" | "remove" | "restore";
  reason: string | null;
};
export type PhaseOverview = {
  version: number | null;
  types: string[];
  parentName: string | null;
  withPlans: number;
  withOpen: number;
  withEnds: number;
  catalog?: { key: string; name: string; version: number | null; position: number }[];
  choices: Choice[];
  entries: Phase[];
};
export type Draft = {
  choice: Choice | null;
  name: string;
  unit: string;
  duration: string;
  start: string;
  end: string;
  reuse: boolean;
};
export type Change = "plan" | "actual" | "remove" | "restore";
export function initialize(choice: Choice | null): Draft {
  const rule = choice?.rule;
  return {
    choice,
    name: choice?.name ?? "",
    unit: rule?.unit ?? "",
    duration: String(rule?.fixed ?? rule?.suggested ?? ""),
    start: "",
    end: "",
    reuse: false,
  };
}
export function editDraft(p: Phase, action: Change): Draft {
  return {
    ...initialize(p),
    unit: p.time_unit ?? "",
    duration: String(p.duration ?? ""),
    start: (action === "actual" ? p.actual_start : p.planned_start) ?? "",
    end: (action === "actual" ? p.actual_end : p.planned_end) ?? "",
  };
}
export function ruleText(rule: Rule) {
  const parts = [];
  if (rule.fixed != null) parts.push("Fixed " + rule.fixed);
  if (rule.min != null && rule.max != null) parts.push(rule.min + "–" + rule.max);
  else if (rule.min != null) parts.push("Minimum " + rule.min);
  else if (rule.max != null) parts.push("Maximum " + rule.max);
  if (rule.unit) parts.push(rule.unit.toLowerCase());
  if (rule.suggested != null) parts.push("· Default " + rule.suggested);
  return parts.join(" ") || "Duration unspecified";
}
export function difference(d: Draft) {
  if (!d.choice || d.choice.source !== "protocol" || !d.duration) return "";
  const r = d.choice.rule,
    n = Number(d.duration);
  return (r.fixed != null && n !== r.fixed) || (r.min != null && n < r.min) || (r.max != null && n > r.max)
    ? "Outside the committed specification. Review this unit plan before saving. The Protocol will stay unchanged."
    : "";
}
function validDate(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export const today = () => new Date().toISOString().slice(0, 10);
// Calendar dates are inclusive. Do not convert calendar months, fractions or clock units.
export function suggestedEnd(d: Draft) {
  const n = Number(d.duration);
  if (!validDate(d.start) || !Number.isSafeInteger(n) || n < 1 || !["Days", "Weeks"].includes(d.unit)) return "";
  const date = new Date(d.start);
  date.setUTCDate(date.getUTCDate() + n * (d.unit === "Weeks" ? 7 : 1) - 1);
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : "";
}
export function draftError(d: Draft, actual = false) {
  if (!actual) {
    if (
      !d.name.trim() ||
      d.name.trim().length > 200 ||
      Array.from(d.name).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
    )
      return "Enter a phase name of up to 200 characters.";
    if ((d.duration || d.unit) && !units.includes(d.unit)) return "Choose a time unit.";
    if (d.duration !== "" && (!(Number(d.duration) > 0) || Number(d.duration) > 1e12))
      return "Use a positive duration up to 1 trillion.";
  }
  if ((d.start && !validDate(d.start)) || (d.end && !validDate(d.end))) return "Check the calendar dates.";
  if (d.start && d.end && d.start > d.end) return "End cannot precede start.";
  if (actual) {
    if (d.end && !d.start) return "Record the start before the end.";
    if (d.start > today() || d.end > today()) return "Actual dates cannot be in the future (UTC).";
  }
  return "";
}
export function planData(d: Draft) {
  return { duration: d.duration ? Number(d.duration) : null, start: d.start || null, end: d.end || null };
}
export function applyData(d: Draft) {
  const v = planData(d);
  return {
    ...v,
    unit: d.unit || null,
    ...(d.choice
      ? { source: d.choice.source, id: d.choice.phase_id, version: d.choice.source_version }
      : { source: "new", name: d.name.trim(), suggested: d.reuse ? v.duration : null }),
  };
}
export function correction(p: Phase, d: Draft) {
  return Boolean((p.actual_start && p.actual_start !== d.start) || (p.actual_end && p.actual_end !== d.end));
}
export function changeData(action: Change, d: Draft) {
  if (action === "plan") return { ...planData(d), unit: d.unit || null };
  if (action === "actual") return { start: d.start || null, end: d.end || null };
  return {};
}
export function errorText(e: unknown) {
  const code = e && typeof e === "object" && "code" in e ? e.code : "";
  switch (code) {
    case "42501":
      return "Phase access unavailable. Check Study permissions.";
    case "40001":
      return "The source or unit plan has changed. Review the latest record before continuing.";
    case "23505":
      return "A local phase with this name already exists. Use the saved phase.";
    case "BS001":
      return "Insufficient Collection allowance. Saved records remain readable.";
    case "22023":
    case "23514":
    case "22008":
      return "Check the phase values, Study status and selection limits.";
    default:
      return "Save could not be confirmed. Check the saved plans before retrying.";
  }
}
