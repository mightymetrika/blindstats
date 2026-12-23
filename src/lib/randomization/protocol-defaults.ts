import { RANDOMIZATION_LIMITS, type RandomizationMethod } from "./plan";
import { METHOD_LABELS, type PlanArm, type PlanStratum } from "./workspace";

export const PROTOCOL_RANDOMIZATION_MAPPING = "blindstats.protocol.randomization.v1" as const;
type Method = RandomizationMethod["kind"];
export interface PlanEditorInitial { method: Method; arms: PlanArm[]; strata: PlanStratum[]; blocks: string }
export type ProtocolSource = { kind: "committed"; version: number } | { kind: "draft"; revision: number; baseVersion: number };
export interface MappedFields {
  method?: Method;
  armIds?: string[];
  ratio?: number[];
  strata?: { id: string; capacity?: number; fixedCounts?: number[] }[];
}
export interface ProtocolInitialization {
  source: ProtocolSource;
  assignmentId: string;
  mappingVersion: typeof PROTOCOL_RANDOMIZATION_MAPPING;
  mapped: MappedFields;
  form: PlanEditorInitial;
}
// Describe the same mapping used to seed the form, without sending record IDs.
export function initializationNotice(initial: ProtocolInitialization): string {
  const {source,mapped} = initial;
  const origin = source.kind==="committed" ? `Protocol version ${source.version}` : `Saved Protocol draft · Revision ${source.revision}`;
  const fields = [
    mapped.method && "method", mapped.armIds && "arm names", mapped.ratio && "ratios",
    mapped.strata && "stratum names",
    mapped.strata?.some(row=>row.capacity!==undefined) && "specified capacities",
    mapped.strata?.some(row=>row.fixedCounts) && "specified fixed counts",
  ].filter(Boolean);
  return `${origin} supplied the starting ${fields.join(", ")}. Other fields start blank or use defaults. Edits do not sync with Protocol.`;
}
export function ordinaryPlanEditorInitial(): PlanEditorInitial {
  return { method: "merged-block", arms: [{id:"A",ratio:"1"},{id:"B",ratio:"1"}], strata: [{id:"All",capacity:"",counts:["",""]}], blocks: "4" };
}
const limits = RANDOMIZATION_LIMITS;
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const int = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
function identifier(v: unknown): string | null {
  if (typeof v !== "string" || /[\x00-\x1f\x7f]/.test(v)) return null;
  const name = v.trim();
  return name && name.length <= limits.identifierLength ? name : null;
}
function sourceIdentity(v: unknown): ProtocolSource | null {
  if (!object(v)) return null;
  if (v.kind === "committed" && int(v.version, 1, 100)) return {kind:"committed",version:v.version};
  if (v.kind === "draft" && int(v.revision, 1, 2147483647) && int(v.baseVersion, 0, 100)) return {kind:"draft",revision:v.revision,baseVersion:v.baseVersion};
  return null;
}
const methods = new Map<string, Method>([
  ...Object.entries(METHOD_LABELS).flatMap(([key,label]) => [[key,key as Method],[label.toLowerCase(),key as Method]] as [string,Method][]),
  ["complete randomization","complete"], ["independent randomization","independent"],
  ["permuted block randomization","permuted-block"], ["merged block randomization","merged-block"],
]);
// A modifier is not an engine method. An explicit unknown method prevents
// importing an operation that might not be random assignment at all.
function methodOf(v: unknown): Method | null | undefined {
  if (v === null || v === undefined) return undefined;
  if (!Array.isArray(v) || !v.every(x => typeof x === "string")) return null;
  const found = new Set<Method>();
  for (const raw of v) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g," ");
    if (["stratified", "stratification", "stratified randomization"].includes(tag)) continue;
    const method = methods.get(tag);
    if (!method) return null;
    found.add(method);
  }
  return found.size > 1 ? null : [...found][0];
}
function labels(rows: unknown[], kind: "arm" | "stratum"): string[] | null {
  const names: string[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (!object(row) || !uuid(row.id) || ids.has(row.id)) return null;
    ids.add(row.id);
    if (kind === "arm" && row.kind !== "condition" && row.kind !== "member") return null;
    const name = identifier(row.name);
    // Do not use email addresses, account IDs or account-derived fallbacks as labels.
    if (!name || (kind === "arm" && row.kind === "member" && (name.includes("@") || uuid(name.toLowerCase())))) return null;
    names.push(name);
  }
  return new Set(names).size === names.length ? names : null;
}
function namedIntegers(v: unknown, names: string[], min: number, max: number): number[] | null {
  if (typeof v !== "string" || names.some(name => /[;=]/.test(name))) return null;
  const values = new Map<string,number>();
  for (const part of v.split(";")) {
    const match = /^([^=]+)=\s*(\d+)\s*$/.exec(part);
    if (!match) return null;
    const name = match[1].trim(), n = Number(match[2]);
    if (!names.includes(name) || values.has(name) || !int(n,min,max)) return null;
    values.set(name,n);
  }
  return values.size === names.length ? names.map(name => values.get(name)!) : null;
}
function ratioOf(v: unknown, names: string[]): number[] | null {
  const named = namedIntegers(v,names,1,limits.blockSize);
  if (named) return named.reduce((a,b)=>a+b,0) <= limits.blockSize ? named : null;
  if (typeof v !== "string" || !/^\s*\d+(\s*:\s*\d+)+\s*$/.test(v)) return null;
  const values = v.split(":").map(Number);
  return values.length === names.length && values.every(n=>int(n,1,limits.blockSize)&&n===values[0]) && values.reduce((a,b)=>a+b,0)<=limits.blockSize ? values : null;
}

/** Only consume the narrow, authorized projection, never a full Protocol document.
 * Ordinary values are deliberately not recorded in mapped. No network or writes. */
export function mapProtocolRandomization(input: unknown): ProtocolInitialization | null {
  if (!object(input) || !object(input.assignment)) return null;
  const source = sourceIdentity(input.source), a = input.assignment;
  if (!source || !uuid(a.id) || !Array.isArray(a.destinations) || !Array.isArray(a.strata) || typeof a.hasOtherDestinations !== "boolean") return null;
  const method = methodOf(a.method);
  if (method === null) return null;
  const form = ordinaryPlanEditorInitial(), mapped: MappedFields = {};
  if (method) { form.method = method; mapped.method = method; }
  const armNames = !a.hasOtherDestinations && a.destinations.length >= 2 && a.destinations.length <= limits.arms ? labels(a.destinations,"arm") : null;
  if (armNames) {
    mapped.armIds = armNames;
    const ratio = form.method !== "complete" ? ratioOf(a.ratio,armNames) : null;
    if (ratio) mapped.ratio = ratio;
    form.arms = armNames.map((id,i)=>({id,ratio:String(ratio?.[i]??1)}));
  }
  const stratumNames = a.strata.length > 0 && a.strata.length <= limits.strata ? labels(a.strata,"stratum") : null;
  if (stratumNames) {
    const rows = a.strata as Record<string,unknown>[];
    const entries: NonNullable<MappedFields["strata"]> = stratumNames.map((id,i)=>{
      const row=rows[i], result: {id:string;capacity?:number;fixedCounts?:number[]}={id};
      if (form.method === "complete") {
        const counts = armNames ? namedIntegers(row.allocation,armNames,0,limits.totalCapacity) : null;
        const total = counts?.reduce((x,y)=>x+y,0) ?? 0;
        if (counts && int(total,1,limits.totalCapacity) && (row.capacity == null || row.capacity === total)) result.fixedCounts = counts;
      } else if (int(row.capacity,1,limits.totalCapacity)) result.capacity = row.capacity;
      return result;
    });
    // Check the known values plus the minimum possible capacity for unfinished rows.
    const minimumTotal = entries.reduce((sum,row)=>sum+(row.capacity??row.fixedCounts?.reduce((x,y)=>x+y,0)??1),0);
    if (minimumTotal > limits.totalCapacity) for (const row of entries) { delete row.capacity; delete row.fixedCounts; }
    mapped.strata = entries;
    form.strata = entries.map(row=>({id:row.id,capacity:row.capacity?.toString()??"",counts:form.arms.map((_,i)=>row.fixedCounts?.[i]?.toString()??"")}));
  } else {
    form.strata[0].counts = form.arms.map(()=>"");
  }
  // The Protocol has no typed block sizes. Keep the ordinary value when legal;
  // leave it empty if an explicit method/arm/ratio combination makes 4 illegal.
  const basis = form.arms.reduce((sum,arm)=>sum+Number(arm.ratio),0);
  if (form.method === "permuted-block" && Number(form.blocks)%basis!==0) form.blocks="";
  // Check the existing engine's padded-work bound, without inventing capacities.
  if (mapped.strata && (form.method === "merged-block" || (form.method === "permuted-block" && form.blocks))) {
    const block = form.method === "merged-block" ? basis : Number(form.blocks);
    const padding = mapped.strata.reduce((sum,row)=>sum+Math.ceil((row.capacity??1)/block)*block*(form.method==="merged-block"?2:1),0);
    if (padding > limits.paddedBlockSlots) {
      for (const row of mapped.strata) delete row.capacity;
      form.strata = form.strata.map(row=>({...row,capacity:""}));
      // If even one unit per stratum exceeds the bound, no combination of these
      // imported values can work. Fall back instead of choosing a new procedure.
      if (mapped.strata.length*block*(form.method==="merged-block"?2:1)>limits.paddedBlockSlots) return null;
    }
  }
  return Object.keys(mapped).length ? {source,assignmentId:a.id,mappingVersion:PROTOCOL_RANDOMIZATION_MAPPING,mapped,form} : null;
}

// Manual text choices only. Generic assignment remains ineligible for v1
// initialization and its signed provenance. Never project personnel here.
export function conditionChoices(input: unknown) {
  if (!object(input) || !object(input.assignment)) return;
  const source = sourceIdentity(input.source), a = input.assignment;
  if (!source || !uuid(a.id) || !Array.isArray(a.strata) || a.hasOtherDestinations !== false ||
      !Array.isArray(a.method) || a.method.length !== 1 || typeof a.method[0] !== "string" ||
      a.method[0].trim().toLowerCase().replace(/\s+/g," ") !== "random assignment" ||
      !Array.isArray(a.destinations) || !labels(a.destinations, "arm")) return;
  const names = a.destinations.filter(row => row.kind === "condition").map(row => row.name.trim() as string);
  if (!names.length || names.length > limits.arms) return;
  return { source, names };
}
