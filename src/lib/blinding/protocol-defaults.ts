import { protocolAccess, validateProtocol } from "../protocol/model";
import { canonical } from "../protocol/structured";

export type BlindingProtocolSource =
  | { kind: "committed"; version: number }
  | { kind: "draft"; revision: number; baseVersion: number };
export type BlindingProtocolDefaults = {
  source: BlindingProtocolSource;
  target: string | null;
  analysisLock: boolean | null;
  independentAuthorization: boolean | null;
};
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown, min: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const boolean = (v: unknown): boolean | null => typeof v === "boolean" ? v : null;

// Only call with a successful authenticated Protocol reader response. No narrative,
// record names, roles, history or IDs leave this projection.
export function blindingProtocolDefaults(workspace: unknown): BlindingProtocolDefaults | null {
  if (!object(workspace) || workspace.archived !== false || !Array.isArray(workspace.versions)) return null;
  const versions = workspace.versions.filter((v): v is { version: number; content: Record<string, unknown> } =>
    object(v) && integer(v.version, 1) && object(v.content));
  if (versions.length !== workspace.versions.length || new Set(versions.map(v => v.version)).size !== versions.length) return null;
  let content: Record<string, unknown>;
  let source: BlindingProtocolSource;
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
  const section = content.blinding;
  if (!object(section) || section.status !== "specified" || !Array.isArray(section.records) || section.records.length !== 1) return null;
  const record = section.records[0];
  if (!object(record) || record.kind !== "protection" || !object(record.values) || !validateProtocol(content)) return null;
  const { information, analysisLock, independentAuthorization } = record.values;
  const target = typeof information === "string" && information.trim() && information.trim().length <= 200 &&
    !Array.from(information).some(c => { const code = c.charCodeAt(0); return code < 32 || (code >= 127 && code <= 159) || code === 0x2028 || code === 0x2029; })
    ? information.trim() : null;
  const result = { source, target, analysisLock: boolean(analysisLock), independentAuthorization: boolean(independentAuthorization) };
  return target || result.analysisLock !== null || result.independentAuthorization !== null ? result : null;
}

export function blindingProtocolSourceLabel(source: BlindingProtocolSource): string {
  return source.kind === "committed" ? `Protocol version ${source.version}` : `Saved Protocol draft (revision ${source.revision})`;
}

export async function loadBlindingProtocolDefaults(
  context: { lifecycle: string; state: string; view: string; active: boolean; caps: ReadonlySet<string> },
  read: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<BlindingProtocolDefaults | null> {
  if (context.lifecycle !== "active" || context.state !== "setup" || context.view !== "plan" || context.active ||
    !context.caps.has("blinding.configure") || !protocolAccess(context.caps).view) return null;
  try {
    const result = await read();
    return result.error ? null : blindingProtocolDefaults(result.data);
  } catch { return null; } // Optional assistance must never prevent ordinary Blinding use.
}

// Compare the saved plan, not unsaved selections or historical protocol adherence.
export function blindingProtocolWarnings(defaults: BlindingProtocolDefaults | null, saved: { require_analysis_lock: boolean; authorization_policy: string }) {
  return {
    analysisLock: defaults?.analysisLock === true && !saved.require_analysis_lock,
    independentAuthorization: defaults?.independentAuthorization === true && saved.authorization_policy === "self_authorization",
  };
}
