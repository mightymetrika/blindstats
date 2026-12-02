import { RANDOMIZATION_ENGINE_VERSION, validateRandomizationPlan, type RandomizationMethod, type RandomizationPlan } from "./plan";

export const CAPABILITIES = [
  ["randomization.configure", "Configure and activate"],
  ["randomization.assign", "Randomly assign units"],
  ["randomization.release", "Authorize or revoke disclosure"],
  ["randomization.reveal", "Reveal authorized allocations"],
  ["randomization.review", "Review outcome-free history"],
] as const;
export type Capability = typeof CAPABILITIES[number][0];
export const METHOD_LABELS: Record<RandomizationMethod["kind"], string> = {
  complete: "Complete randomization (fixed counts)",
  independent: "Independent randomization (probabilities)",
  "permuted-block": "Permuted-block randomization",
  "merged-block": "Merged-block randomization",
};
export interface Member { userId: string; email: string | null; canReveal: boolean; capabilities: Capability[] }
export interface Unit { unitId: string; stratumId: string }
export interface RevealedUnit extends Unit { armId: string; assignmentEventId: string; assignedAt: string; firstRevealedAt: string; recipientFirstRevealedAt: string }
interface BaseCertificate { schemaVersion: string; eventId: string; studyId: string; workflowId: string; planVersion: number; engineVersion: string; method: RandomizationMethod["kind"]; commitment: string }
export interface AssignmentCertificate extends BaseCertificate { kind: "assignment"; assignedAt: string; assignedBy: string; units: Unit[] }
export interface RevelationCertificate extends BaseCertificate { kind: "revelation"; recipientId: string; grantId: string; authorizedAt: string; authorizedBy: string; revealedAt: string; units: RevealedUnit[] }
export type Certificate = AssignmentCertificate | RevelationCertificate;
export interface Grant { id: string; actor_id: string; recipient_id: string; authorized_at: string; unit_ids: string[]; revoked_at: string | null; available: boolean }
export interface Revelation { id: string; grant_id: string; recipient_id: string; revealed_at: string; unit_ids: string[] }
export interface StratumStatus { id: string; capacity: number; assignedCount: number }
export interface Workflow { workflowId: string; studyId: string; activatedAt: string; activatedBy: string; planVersion: number; engineVersion: string; method: RandomizationMethod["kind"]; commitment: string; plan: RandomizationPlan | null; strata: StratumStatus[] | null; assignments: AssignmentCertificate[]; grants: Grant[]; revelations: Revelation[] }
export type HistoryKind = "assignments" | "grants" | "revelations";
export type Offsets = Record<HistoryKind, number>;
export const HISTORY_PAGE_SIZE = 25;
export function historyOffsets(query: Record<string, string | string[] | undefined>): Offsets {
  function offset(key: HistoryKind) {
    const value = query[key];
    if (typeof value !== "string" || !/^\d+$/.test(value)) return 0;
    const n = Number(value);
    return Number.isSafeInteger(n) && n <= 2_147_483_647 ? n : 0;
  }
  return { assignments: offset("assignments"), grants: offset("grants"), revelations: offset("revelations") };
}
export function historyHref(offsets: Offsets, kind: HistoryKind, offset: number) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...offsets, [kind]: offset })) if (value) query.set(key, String(value));
  return `?${query.toString()}`;
}
export interface PlanArm { id: string; ratio: string }
export interface PlanStratum { id: string; capacity: string; counts: string[] }
export function buildPlan(arms: PlanArm[], method: RandomizationMethod["kind"], strata: PlanStratum[], blockSizes: string): RandomizationPlan {
  function number(value: string) { return /^\d+$/.test(value.trim()) ? Number(value) : NaN; }
  const ratio = arms.map(a => number(a.ratio));
  const design = method === "complete" ? { kind: method } : method === "permuted-block" ? { kind: method, ratio, blockSizes: blockSizes.split(",").map(number) } : { kind: method, ratio };
  return validateRandomizationPlan({ engineVersion: RANDOMIZATION_ENGINE_VERSION, armIds: arms.map(a => a.id.trim()), method: design,
    strata: strata.map(s => {
      const fixedCounts = s.counts.map(number);
      return { id: s.id.trim(), capacity: method === "complete" ? fixedCounts.reduce((a,b)=>a+b,0) : number(s.capacity), ...(method === "complete" ? { fixedCounts } : {}) };
    }) });
}
export function parseUnitIds(text: string): string[] {
  const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  if (!lines.length || lines.length > 1000) throw new Error("Enter 1 to 1,000 unit identifiers, one per line.");
  if (lines.some(x => x.length > 128 || Array.from(x).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))) throw new Error("Use identifiers of at most 128 characters without control characters.");
  if (new Set(lines).size !== lines.length) throw new Error("Unit identifiers must be unique within the batch.");
  return lines;
}
export function parseRoster(text: string, defaultStratum: string, strata: StratumStatus[]): Unit[] {
  const lines = text.split(/\r?\n/).filter(x => x.trim());
  const ids: string[] = [];
  const roster = lines.map(line => {
    const parts = line.split("\t").map(x=>x.trim());
    if (parts.length > 2) throw new Error("Use one unit ID per line, optionally followed by a tab and stratum ID.");
    ids.push(parts[0]);
    const stratumId = parts.length === 2 ? parts[1] : defaultStratum;
    if (!parts[0] || !strata.some(s=>s.id === stratumId)) throw new Error("Each unit needs an identifier and a valid stratum.");
    return { unitId: parts[0], stratumId };
  });
  parseUnitIds(ids.join("\n"));
  // Availability is enforced transactionally; do not reject retries based on a stale count.
  return roster;
}
