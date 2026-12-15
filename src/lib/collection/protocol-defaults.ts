import { canonical } from "../protocol/structured";

export type CollectionProtocolSource =
  | { kind: "committed"; version: number }
  | { kind: "draft"; revision: number; baseVersion: number };
export type CollectionProtocolDefaults = {
  source: CollectionProtocolSource;
  unitTypes: string[];
  occasionLabels: string[];
  instrumentTitles: string[];
};

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, minimum: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;

function names(content: Record<string, unknown>, section: string, kind: string, max: number): string[] {
  const block = content[section];
  if (!object(block) || block.status !== "specified" || !Array.isArray(block.records)) return [];
  const result = new Set<string>();
  for (const record of block.records) {
    if (!object(record) || record.kind !== kind || typeof record.name !== "string") continue;
    // Match the editable HTML field limit; never truncate or silently remove control characters.
    const name = record.name.trim();
    if (name && name.length <= max && !Array.from(record.name).some(c => { const code = c.charCodeAt(0); return code < 32 || (code >= 127 && code <= 159); })) result.add(name);
  }
  return [...result];
}

// The caller must use the authenticated, authorized Protocol read. No IDs, history,
// narrative, notes, account information or record values leave this projection.
export function collectionProtocolDefaults(workspace: unknown): CollectionProtocolDefaults | null {
  if (!object(workspace) || workspace.admin !== true || workspace.archived !== false || !Array.isArray(workspace.versions)) return null;
  const versions = workspace.versions.filter((v): v is { version: number; content: Record<string, unknown> } =>
    object(v) && integer(v.version, 1) && object(v.content));
  if (versions.length !== workspace.versions.length || new Set(versions.map(v => v.version)).size !== versions.length) return null;
  let content: Record<string, unknown>;
  let source: CollectionProtocolSource;
  if (workspace.draft !== null) {
    const draft = workspace.draft;
    if (!object(draft) || !integer(draft.revision, 1) || !integer(draft.base_version, 0) || !object(draft.content)) return null;
    const base = versions.find(v => v.version === draft.base_version);
    if (draft.base_version !== 0 && !base) return null;
    content = draft.content;
    source = base && canonical(base.content) === canonical(content)
      ? { kind: "committed", version: base.version }
      : { kind: "draft", revision: draft.revision, baseVersion: draft.base_version };
  } else {
    const latest = versions.reduce<(typeof versions)[number] | undefined>((best, v) => !best || v.version > best.version ? v : best, undefined);
    if (!latest) return null;
    content = latest.content;
    source = { kind: "committed", version: latest.version };
  }
  const unitTypes = names(content, "design", "unit", 80);
  const occasionLabels = names(content, "collection", "occasion", 120);
  const instrumentTitles = names(content, "collection", "instrument", 200);
  return unitTypes.length || occasionLabels.length || instrumentTitles.length
    ? { source, unitTypes, occasionLabels, instrumentTitles } : null;
}

export function singleRecommendation(values?: readonly string[]): string {
  return values?.length === 1 ? values[0] : "";
}
