import { csvCell } from "./export";
import type { RevelationCertificate, Unit } from "../randomization/workspace";

export type EnrollmentDecision = {
  id: string; response_revision: number; decision_revision: number; eligible: boolean;
  stratum_id: string | null; eligibility_note: string; committed_at: string;
  committed_by: string; assignment_id: string | null;
};
export type EnrollmentStatus = { mode: "no_plan" } | { mode: "standalone"; canEnable: boolean } | {
  mode: "linked"; unitType: string; occasion: string; instrument: string; version: number;
  matchesTask: boolean; strata: string[]; history: EnrollmentDecision[];
};
export function formatReadyRoster(units: Unit[]): string {
  if (!Array.isArray(units) || units.length > 1000 || new Set(units.map(u => u.unitId)).size !== units.length || units.some(u => !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(u.unitId) || typeof u.stratumId !== "string" || !u.stratumId || u.stratumId.length > 128 || u.stratumId !== u.stratumId.trim() || /[\u0000-\u001f\u007f]/.test(u.stratumId))) {
    throw new Error("Invalid committed enrollment roster.");
  }
  return units.map(u => `${u.unitId}\t${u.stratumId}`).join("\n");
}

// This is a local derivative of an already-authorized revelation certificate.
// It never queries allocations, makes disclosure decisions or joins outcomes.
export function buildAllocationCsv(certificate: RevelationCertificate): string {
  if (certificate.kind !== "revelation") throw new Error("An allocation revelation certificate is required.");
  const rows = [["assignment_unit_research_id", "stratum_id", "allocation", "assignment_event_id", "assigned_at", "revelation_event_id", "workflow_id"]];
  for (const u of certificate.units) rows.push([u.unitId, u.stratumId, u.armId, u.assignmentEventId, u.assignedAt, certificate.eventId, certificate.workflowId]);
  return rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
