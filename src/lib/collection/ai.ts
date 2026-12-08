// Server-only provider boundary. No database data is loaded here.
import { ITEM_TYPES, isChoice, parseDefinition, validateDraft, type Definition, type ItemType } from "./model";
export const AI_MODEL = "gpt-6-luna";
export const AI_OUTPUT_LIMIT = 4096;
export const AI_BODY_LIMIT = 24000;
export type AiInput = { prompt: string; draft: Definition | null; consent: true };
export type Usage = { input: number; output: number };
function record(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Invalid AI data");
  return v as Record<string, unknown>;
}
export function parseAiInput(value: unknown): AiInput {
  const x = record(value);
  if (Object.keys(x).length !== 3 || !Object.hasOwn(x, "draft") || x.consent !== true || typeof x.prompt !== "string" || !x.prompt.trim() || x.prompt.length > 2000) throw new Error("Invalid AI request");
  const draft = x.draft === null ? null : x.draft as Definition;
  if (draft !== null) validateDraft(draft);
  if (new TextEncoder().encode(JSON.stringify(value)).length > AI_BODY_LIMIT) throw new Error("AI request too large");
  return { prompt: x.prompt.trim(), draft, consent: true };
}
// All keys required for strict Structured Outputs. Non-choice options use null
// on the wire only; normalize to the established portable instrument schema.
const schema = { type: "object", additionalProperties: false, required: ["schemaVersion", "title", "items"], properties: {
  schemaVersion: { type: "integer", enum: [1] }, title: { type: "string" }, items: { type: "array", items: {
    type: "object", additionalProperties: false, required: ["id", "label", "type", "options"], properties: {
      id: { type: "string" }, label: { type: "string" }, type: { type: "string", enum: ITEM_TYPES },
      options: { anyOf: [{ type: "null" }, { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "label", "code"], properties: { id: { type: "string" }, label: { type: "string" }, code: { type: "integer" } } } }] },
    },
  } },
} };
export function providerBody(input: AiInput) {
  return { model: AI_MODEL, store: false, service_tier: "default", reasoning_effort: "none", max_completion_tokens: AI_OUTPUT_LIMIT, n: 1,
    messages: [{ role: "system", content: "Draft synthetic research instrument definitions only. Produce clear neutral single-construct items; use supported types and stable unique identifiers, unique integer codes per choice item, null options for non-choice items. Keep drafts concise (at most 20 items and 10 options each). For revisions preserve IDs, types and code mappings unless a measurement changes, then use a distinct ID. Do not claim validity, invent scale attribution or include participant data, treatment allocations, eligibility decisions or real identifying details. The researcher must review and validate all content." },
      { role: "user", content: JSON.stringify({ instruction: input.prompt, existingInstrument: input.draft }) }],
    response_format: { type: "json_schema", json_schema: { name: "instrument_v1", strict: true, schema } },
  };
}
export function parseProviderResponse(value: unknown): { usage: Usage; definition: Definition | null } {
  const x = record(value), u = record(x.usage);
  const input = u.prompt_tokens, output = u.completion_tokens;
  if (x.model !== AI_MODEL || x.service_tier !== undefined && x.service_tier !== "default" || typeof input !== "number" || !Number.isInteger(input) || input < 1 || input > 1050000 || typeof output !== "number" || !Number.isInteger(output) || output < 0 || output > AI_OUTPUT_LIMIT) throw new Error("Unverifiable AI usage");
  const usage = { input, output };
  try {
    if (!Array.isArray(x.choices) || x.choices.length !== 1) throw new Error();
    const choice = record(x.choices[0]), message = record(choice.message);
    if (choice.finish_reason !== "stop" || message.refusal || typeof message.content !== "string") throw new Error();
    const raw = record(JSON.parse(message.content));
    if (!Array.isArray(raw.items) || raw.items.length > 20) throw new Error();
    const items = raw.items.map(v => {
      const item = record(v);
      if (isChoice(item.type as ItemType)) {
        if (!Array.isArray(item.options) || item.options.length > 10) throw new Error();
        return item;
      }
      if (item.options !== null) throw new Error();
      const { options, ...rest } = item;
      if (options !== null) throw new Error();
      return rest;
    });
    return { usage, definition: parseDefinition({ ...raw, items }) };
  } catch { return { usage, definition: null }; }
}
export function aiConfig(env: NodeJS.ProcessEnv = process.env, now = Date.now()) {
  if (env.BLINDSTATS_AI_ENABLED !== "true") return null;
  const project = env.OPENAI_PROJECT_ID, reviewUntil = env.BLINDSTATS_AI_PRICE_REVIEW_UNTIL;
  if (!project || !/^proj_[A-Za-z0-9_-]+$/.test(project) || !reviewUntil || !/^\d{4}-\d{2}-\d{2}$/.test(reviewUntil)) return null;
  const expires = Date.parse(`${reviewUntil}T23:59:59Z`);
  if (!Number.isFinite(expires) || expires <= now || expires > now + 31 * 86400000) return null;
  const key = env.OPENAI_API_KEY, serviceKey = env.SUPABASE_SERVICE_ROLE_KEY, origin = env.BLINDSTATS_APP_URL, url = env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !serviceKey || !origin || !url) return null;
  try {
    const o = new URL(origin), live = url === "https://nafujgfnylnvmmhpbpot.supabase.co";
    if (o.origin !== origin || o.username || o.password || (live ? origin !== "https://blindstats.com" : url !== "https://kfrfemqoalzxwzecyjjf.supabase.co" || !(o.protocol === "http:" && ["localhost", "127.0.0.1"].includes(o.hostname) || o.protocol === "https:" && o.hostname.endsWith(".vercel.app")))) return null;
    if (env.VERCEL_ENV && (env.VERCEL_ENV === "production") !== live) return null;
    return { key, project, serviceKey, origin, url };
  } catch { return null; }
}
