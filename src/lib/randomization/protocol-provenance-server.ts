// Node-only: never import this module from a client component.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { mapProtocolRandomization, PROTOCOL_RANDOMIZATION_MAPPING, type ProtocolInitialization, type ProtocolSource } from "./protocol-defaults";
import { provenanceOf } from "./protocol-provenance";

const PURPOSE = "blindstats.randomization.protocol-initialization.v1";
const MAX_TOKEN = 2048;
interface Reference { studyId: string; actor: string; source: ProtocolSource; assignmentId: string; mappingVersion: typeof PROTOCOL_RANDOMIZATION_MAPPING; digest: string }
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(k => `${JSON.stringify(k)}:${canonical(record[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
function digest(projection: unknown, initial: ProtocolInitialization): string {
  return createHash("sha256").update(canonical([projection, provenanceOf(initial)])).digest("hex");
}
function mac(payload: string, secret: string): Buffer {
  const key = createHmac("sha256", secret).update(PURPOSE).digest();
  return createHmac("sha256", key).update(payload).digest();
}
export function issueProtocolReference(studyId: string, actor: string, projection: unknown, initial: ProtocolInitialization, secret = process.env.SUPABASE_SERVICE_ROLE_KEY): string | undefined {
  if (!secret) return undefined;
  const ref: Reference = {studyId: studyId.toLowerCase(), actor: actor.toLowerCase(), source: initial.source, assignmentId: initial.assignmentId, mappingVersion: initial.mappingVersion, digest: digest(projection, initial)};
  const payload = Buffer.from(JSON.stringify(ref)).toString("base64url");
  return `${payload}.${mac(payload,secret).toString("base64url")}`;
}
export function readProtocolReference(token: unknown, studyId: string, actor: string, secret: string): Reference | null {
  if (typeof token !== "string" || token.length > MAX_TOKEN || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const [payload, signature] = token.split(".");
    const actual = Buffer.from(signature,"base64url"), expected = mac(payload,secret);
    if (actual.length !== expected.length || !timingSafeEqual(actual,expected)) return null;
    const ref = JSON.parse(Buffer.from(payload,"base64url").toString("utf8")) as Reference;
    if (ref.studyId !== studyId.toLowerCase() || ref.actor !== actor.toLowerCase() || ref.mappingVersion !== PROTOCOL_RANDOMIZATION_MAPPING) return null;
    return ref;
  } catch { return null; }
}
export function verifyProtocolProjection(ref: Reference, projection: unknown) {
  const initial = mapProtocolRandomization(projection);
  if (!initial || initial.assignmentId !== ref.assignmentId || canonical(initial.source) !== canonical(ref.source) || digest(projection,initial) !== ref.digest) return null;
  return provenanceOf(initial);
}
