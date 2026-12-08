import { describe, expect, it } from "vitest";
import { buildAllocationCsv, formatReadyRoster } from "./assignment";
import type { RevelationCertificate } from "../randomization/workspace";
const certificate: RevelationCertificate = { schemaVersion: "blindstats.randomization.certificate.v1", kind: "revelation", eventId: "revelation", studyId: "study", workflowId: "workflow", planVersion: 1, engineVersion: "blindstats.randomization.v1", method: "complete", commitment: "a".repeat(64), recipientId: "recipient", grantId: "grant", authorizedAt: "2026-12-08T00:00:00Z", authorizedBy: "operator", revealedAt: "2026-12-08T00:00:00Z", units: [{ unitId: "School1", stratumId: "North", armId: "=unsafe", assignmentEventId: "assignment", assignedAt: "2026-12-08T00:00:00Z", firstRevealedAt: "2026-12-08T00:00:00Z", recipientFirstRevealedAt: "2026-12-08T00:00:00Z" }] };
describe("enrollment linkage data boundaries", () => {
  it("preserves ready roster order and committed strata for the existing assignment parser", () => {
    expect(formatReadyRoster([{ unitId: "School2", stratumId: "South" }, { unitId: "School1", stratumId: "North" }])).toBe("School2\tSouth\nSchool1\tNorth");
    expect(formatReadyRoster([])).toBe("");
    expect(() => formatReadyRoster([{ unitId: "P1", stratumId: "A\tB" }])).toThrow();
    expect(() => formatReadyRoster([{ unitId: "P1", stratumId: "A" }, { unitId: "P1", stratumId: "B" }])).toThrow();
  });
  it("exports only an already-revealed allocation with its join key and event provenance", () => {
    const csv = buildAllocationCsv(certificate);
    expect(csv).toContain('"assignment_unit_research_id","stratum_id","allocation"');
    expect(csv).toContain('"School1","North","\'=unsafe","assignment"');
    expect(csv).toContain('"revelation","workflow"');
    expect(csv).not.toContain("recipient");
    expect(() => buildAllocationCsv({ ...certificate, kind: "assignment" } as unknown as RevelationCertificate)).toThrow();
  });
});
