export const ITEM_TYPES = ["text", "integer", "decimal", "date", "single_choice", "multiple_choice"] as const;
export type ItemType = typeof ITEM_TYPES[number];
export type Option = { id: string; label: string; code: number };
export type Item = { id: string; label: string; type: ItemType; options?: Option[] };
export type Definition = { schemaVersion: 1; title: string; items: Item[] };
export const MISSING_REASONS = ["not_collected", "declined", "not_applicable"] as const;
export type MissingReason = typeof MISSING_REASONS[number];
export type Answer = { state: "observed"; value: string | number | string[] } | { state: "missing"; reason: MissingReason };
export type Answers = Record<string, Answer>;
export type Unit = { id: string; research_id: string; unit_type: string; parent_id: string | null };
export type Instrument = { instrument_id: string; version: number; title: string };
export type Occasion = { id: string; label: string };
export type Task = { id: string; research_id: string; occasion: string; title: string; instrument_version: number; revision: number };
export type Response = { revision: number; answers: Answers; reason?: string | null; entry_actor_id?: string; recorded_at: string; entry_mode: "study_personnel" };
export type TaskDetail = { id: string; research_id: string; occasion: string; instrument_id: string; instrument_version: number; definition: Definition; latest_revision: number; response: Response | null };
export type Lists = { units: Unit[]; instruments: Instrument[]; occasions: Occasion[]; tasks: Task[] };
export const PAGE_SIZE = 50;
export function canManageCollection(caps: ReadonlySet<string>) {
  return ["study.manage", "membership.manage", "capability.manage"].every(c => caps.has(c));
}
const identifier = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function keys(value: Record<string, unknown>, allowed: string[]) { return Object.keys(value).every(k => allowed.includes(k)); }
function label(value: unknown, max: number): value is string { return typeof value === "string" && value.trim().length > 0 && Array.from(value.trim()).length <= max; }
export function isChoice(type: ItemType) { return type === "single_choice" || type === "multiple_choice"; }
export function parseDefinition(value: unknown): Definition {
  if (!object(value) || !keys(value, ["schemaVersion", "title", "items"]) || value.schemaVersion !== 1 || !label(value.title, 200) || !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100) throw new Error("Use a version 1 instrument with a title and 1–100 items.");
  const ids = new Set<string>();
  for (const item of value.items) {
    if (!object(item) || !keys(item, ["id", "label", "type", "options"]) || typeof item.id !== "string" || !identifier.test(item.id) || !label(item.label, 1000) || !ITEM_TYPES.includes(item.type as ItemType)) throw new Error("Each item needs a valid variable identifier, wording and supported type.");
    if (ids.has(item.id)) throw new Error("Variable identifiers must be unique.");
    ids.add(item.id);
    if (isChoice(item.type as ItemType)) {
      if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 50) throw new Error("Choice items need 2–50 options.");
      const optionIds = new Set<string>(), codes = new Set<number>();
      for (const opt of item.options) {
        if (!object(opt) || !keys(opt, ["id", "label", "code"]) || typeof opt.id !== "string" || !identifier.test(opt.id) || !label(opt.label, 300) || typeof opt.code !== "number" || !Number.isInteger(opt.code) || Math.abs(opt.code) > 999999) throw new Error("Each option needs a valid identifier, label and integer code.");
        if (optionIds.has(opt.id) || codes.has(opt.code)) throw new Error("Option identifiers and codes must be unique within an item.");
        optionIds.add(opt.id); codes.add(opt.code);
      }
    } else if (Object.prototype.hasOwnProperty.call(item, "options")) throw new Error("Only choice items may have options.");
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > 100000) throw new Error("Instrument definition is too large.");
  return value as Definition;
}
export function answerFor(answers: Answers, id: string): Answer | undefined { return Object.prototype.hasOwnProperty.call(answers, id) ? answers[id] : undefined; }
export function validateAnswers(def: Definition, answers: Answers): void {
  if (Object.keys(answers).length !== def.items.length) throw new Error("Record an observed answer or missing reason for every item.");
  for (const item of def.items) {
    const answer = answerFor(answers, item.id);
    if (!answer) throw new Error(`Record an answer for ${item.id}.`);
    if (answer.state === "missing") {
      if (!MISSING_REASONS.includes(answer.reason)) throw new Error(`Invalid missing reason for ${item.id}.`);
      continue;
    }
    const v = answer.value;
    let valid = false;
    if (item.type === "text") valid = label(v, 4000);
    if (item.type === "integer" || item.type === "decimal") valid = typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e12 && (item.type !== "integer" || Number.isInteger(v));
    if (item.type === "date") valid = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith("0000") && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
    if (item.type === "single_choice") valid = typeof v === "string" && !!item.options?.some(o => o.id === v);
    if (item.type === "multiple_choice") valid = Array.isArray(v) && v.length > 0 && new Set(v).size === v.length && v.every(id => item.options?.some(o => o.id === id));
    if (!valid) throw new Error(`Invalid observed answer for ${item.id}.`);
  }
  if (new TextEncoder().encode(JSON.stringify(answers)).length > 100000) throw new Error("Response is too large.");
}
export function blankDefinition(): Definition { return { schemaVersion: 1, title: "", items: [{ id: "item_1", label: "", type: "text" }] }; }

export type SavedDraft = { instrument_id: string; base_version: number; revision: number; title: string };
export type TaskGrant = { user_id: string; email: string | null; granted_at: string };
export function canEnterCollection(caps: ReadonlySet<string>) {
  return caps.has("collection.enter") && !["analysis.lock", "unblinding.request", "unblinded.receive"].some(c => caps.has(c));
}
// Durable drafts may contain blank wording, but not invalid identifiers/codes.
export function validateDraft(d: Definition): void {
  if (new TextEncoder().encode(JSON.stringify(d)).length > 100000) throw new Error("Instrument draft is too large.");
  parseDefinition({ ...d, title: d.title.trim() ? d.title : "Draft", items: d.items.map(item => ({ ...item, label: item.label.trim() ? item.label : "Draft", ...(item.options ? { options: item.options.map(o => ({ ...o, label: o.label.trim() ? o.label : "Draft" })) } : {}) })) });
}
