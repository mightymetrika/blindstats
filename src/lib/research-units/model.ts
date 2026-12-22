import { phaseFilters, type PhaseFilter, type PhaseOverview } from "./phases";
import type { Unit } from "@/lib/collection/model";
import { protocolAccess } from "@/lib/protocol/model";
import { canManageCollection } from "@/lib/collection/model";

export const UNIT_PAGE_SIZE = 50;
export const progressOptions = ["all", "unscheduled", "unrecorded", "recorded"] as const;
export type Progress = (typeof progressOptions)[number];
export type UnitSummary = Unit & {
  focus?: {
    start: string | null;
    end: string | null;
    actualStart: string | null;
    actualEnd: string | null;
    duration: number | null;
    unit: string | null;
  } | null;
  plans?: number;
  open_count?: number;
  open_names?: string[];
  ended?: number;
  undated?: number;
  parent_research_id: string | null;
  created_at: string;
  scheduled_count: number;
  recorded_count: number;
};
export type UnitTask = {
  id: string;
  occasion: string;
  title: string;
  instrument_version: number;
  revision: number;
  created_at: string;
};
export type Overview = {
  phases?: PhaseOverview;
  totals: { units: number; scheduled: number; recorded: number };
  matched: number;
  units: UnitSummary[];
  selected: UnitSummary | null;
  tasks: UnitTask[];
};
export type Filters = {
  focus?: string;
  phase?: PhaseFilter;
  parent?: string;
  type?: string;
  q: string;
  progress: Progress;
  offset: number;
  unit: string | null;
  taskOffset: number;
};
export function canOpenResearchUnits(caps: ReadonlySet<string>, protection: string) {
  return protection === "managed_at_rest_v1" && canManageCollection(caps) && protocolAccess(caps).admin;
}
export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}
function offset(value: unknown) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 0;
  const n = Number(value);
  return Number.isSafeInteger(n) && n <= 2147483600 && n % UNIT_PAGE_SIZE === 0 ? n : 0;
}
export function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  return {
    ...(typeof params.phase === "string" && params.phase !== "all" && Object.hasOwn(phaseFilters, params.phase)
      ? { phase: params.phase as PhaseFilter }
      : {}),
    ...(typeof params.focus === "string" &&
    /^(local|[1-9][0-9]{0,2}):[0-9a-f-]{36}$/.test(params.focus) &&
    isUuid(params.focus.split(":")[1])
      ? { focus: params.focus }
      : {}),
    ...(isUuid(params.parent) ? { parent: params.parent } : {}),
    ...(typeof params.type === "string" && params.type && Array.from(params.type).length <= 80
      ? { type: params.type }
      : {}),
    q: typeof params.q === "string" ? params.q.trim().slice(0, 128) : "",
    progress: progressOptions.includes(params.progress as Progress) ? (params.progress as Progress) : "all",
    offset: offset(params.offset),
    unit: isUuid(params.unit) ? params.unit : null,
    taskOffset: isUuid(params.unit) ? offset(params.taskOffset) : 0,
  };
}
export function unitHref(studyId: string, filters: Filters, changes: Partial<Filters> = {}) {
  const f = { ...filters, ...changes };
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.progress !== "all") p.set("progress", f.progress);
  if (f.phase && f.phase !== "all") p.set("phase", f.phase);
  if (f.focus) p.set("focus", f.focus);
  if (f.parent) p.set("parent", f.parent);
  if (f.type) p.set("type", f.type);
  if (f.offset) p.set("offset", String(f.offset));
  if (f.unit) p.set("unit", f.unit);
  if (f.unit && f.taskOffset) p.set("taskOffset", String(f.taskOffset));
  return `/studies/${studyId}/research-units${p.size ? `?${p}` : ""}`;
}
export function progressLabel(unit: Pick<UnitSummary, "scheduled_count" | "recorded_count">) {
  return unit.scheduled_count === 0
    ? "No collection tasks"
    : `${unit.recorded_count} of ${unit.scheduled_count} existing ${unit.scheduled_count === 1 ? "task" : "tasks"} with a response`;
}
