// Shared data shape only. Signing and verification stay in the server module.
import type { MappedFields, ProtocolInitialization } from "./protocol-defaults";
import { METHOD_LABELS } from "./workspace";
export type ProtocolProvenance = Pick<ProtocolInitialization, "source" | "assignmentId" | "mappingVersion" | "mapped">;
export function provenanceOf(initial: ProtocolInitialization): ProtocolProvenance {
  return { source: initial.source, assignmentId: initial.assignmentId, mappingVersion: initial.mappingVersion, mapped: initial.mapped };
}
export function mappedSummary(mapped: MappedFields): string[] {
  return [
    ...(mapped.method ? [`Method: ${METHOD_LABELS[mapped.method]}`] : []),
    ...(mapped.armIds ? [`Arms: ${mapped.armIds.join(", ")}`] : []),
    ...(mapped.ratio ? [`Ratio: ${mapped.ratio.join(":")}`] : []),
    ...(mapped.strata?.map(s => `${s.id}${s.capacity !== undefined ? `: capacity ${s.capacity}` : ""}${s.fixedCounts ? `: fixed counts ${s.fixedCounts.join(", ")}` : ""}`) ?? []),
  ];
}
