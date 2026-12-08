import { describe, expect, it } from "vitest";
import { AI_MODEL, aiConfig, parseAiInput, parseProviderResponse, providerBody } from "./ai";
const draft = { schemaVersion: 1, title: "Synthetic", items: [{ id: "score", label: "Score", type: "integer" }] };
const input = { prompt: "Make a synthetic instrument", draft: null, consent: true };
const wire = { ...draft, items: [{ ...draft.items[0], options: null }] };
const reply = (content: unknown, finish_reason = "stop") => ({ model: AI_MODEL, service_tier: "default", usage: { prompt_tokens: 120, completion_tokens: 30 }, choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] });
describe("AI instrument boundary", () => {
  it("requires explicit consent and rejects extra fields, excessive instructions and malformed drafts", () => {
    expect(parseAiInput(input)).toEqual(input);
    for (const bad of [{ ...input, consent: false }, { ...input, responses: [] }, { ...input, prompt: "x".repeat(2001) }, { ...input, draft: { ...draft, participant: "x" } }, { ...input, draft: { ...draft, items: [{ ...draft.items[0], answer: 7 }] } }]) expect(() => parseAiInput(bad)).toThrow();
  });
  it("sends only the chosen instrument materials, fixed schema, single output and no tools", () => {
    const body = providerBody(parseAiInput({ ...input, draft }));
    expect(body).toMatchObject({ model: AI_MODEL, store: false, service_tier: "default", max_completion_tokens: 4096, n: 1, response_format: { type: "json_schema", json_schema: { strict: true } } });
    expect(body).not.toHaveProperty("tools");
    expect(JSON.parse(body.messages[1].content)).toEqual({ instruction: input.prompt, existingInstrument: draft });
    expect(JSON.parse(providerBody(parseAiInput(input)).messages[1].content).existingInstrument).toBeNull();
  });
  it("normalizes nullable options and rejects invalid code mappings and truncated/refused outputs while accounting usage", () => {
    expect(parseProviderResponse(reply(wire))).toEqual({ usage: { input: 120, output: 30 }, definition: draft });
    expect(parseProviderResponse(reply(wire, "length")).definition).toBeNull();
    expect(parseProviderResponse(reply({ ...wire, items: [{ id: "x", label: "X", type: "single_choice", options: [{ id: "a", label: "A", code: 1 }, { id: "b", label: "B", code: 1 }] }] })).definition).toBeNull();
    expect(parseProviderResponse({ ...reply(wire), choices: [{ finish_reason: "stop", message: { refusal: "refused" } }] }).definition).toBeNull();
  });
  it("fails closed on unverifiable model or token usage", () => {
    for (const bad of [{ ...reply(wire), model: "other" }, { ...reply(wire), usage: null }, { ...reply(wire), usage: { prompt_tokens: 120, completion_tokens: 4097 } }, { ...reply(wire), service_tier: "priority" }]) expect(() => parseProviderResponse(bad)).toThrow();
  });
  it("requires explicit environment enablement and isolates Development from Production", () => {
    const env = { NODE_ENV: "test" as const, OPENAI_PROJECT_ID: "proj_fixture", BLINDSTATS_AI_PRICE_REVIEW_UNTIL: new Date(Date.now()+86400000).toISOString().slice(0,10), BLINDSTATS_AI_ENABLED: "true", OPENAI_API_KEY: "fixture", SUPABASE_SERVICE_ROLE_KEY: "fixture", NEXT_PUBLIC_SUPABASE_URL: "https://kfrfemqoalzxwzecyjjf.supabase.co", BLINDSTATS_APP_URL: "http://localhost:3000" };
    expect(aiConfig(env)?.origin).toBe(env.BLINDSTATS_APP_URL);
    expect(aiConfig({ ...env, BLINDSTATS_AI_ENABLED: "false" })).toBeNull();
    expect(aiConfig({ ...env, BLINDSTATS_AI_PRICE_REVIEW_UNTIL: "2000-01-01" })).toBeNull();
    expect(aiConfig({ ...env, OPENAI_PROJECT_ID: "" })).toBeNull();
    expect(aiConfig({ ...env, VERCEL_ENV: "production" })).toBeNull();
    expect(aiConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://nafujgfnylnvmmhpbpot.supabase.co" })).toBeNull();
  });
});
