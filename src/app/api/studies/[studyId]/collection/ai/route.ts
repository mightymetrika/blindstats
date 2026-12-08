import { randomUUID } from "node:crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { AI_BODY_LIMIT, aiConfig, parseAiInput, parseProviderResponse, providerBody } from "@/lib/collection/ai";
export const runtime = "nodejs";
export const maxDuration = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function response(body: object, status: number) { return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } }); }
async function boundedBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > AI_BODY_LIMIT) throw new Error();
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally { await reader.cancel().catch(() => {}); }
}
export async function POST(request: Request, { params }: { params: Promise<{ studyId: string }> }) {
  const config = aiConfig();
  if (!config) return response({ error: "Instrument assistance is unavailable. Manual editing remains available." }, 503);
  if (request.headers.get("origin") !== config.origin) return response({ error: "Cross-origin request rejected." }, 403);
  const { studyId } = await params;
  if (!UUID.test(studyId)) return response({ error: "Study not found." }, 404);
  try {
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    const actor = data?.claims?.sub;
    if (error || typeof actor !== "string" || !UUID.test(actor)) return response({ error: "Authentication required." }, 401);
    let input;
    try { input = parseAiInput(await boundedBody(request)); }
    catch { return response({ error: "Provide a short synthetic instrument instruction and explicit consent. Large or invalid drafts cannot be sent." }, 400); }
    const admin = createAdminClient(config.url, config.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const id = randomUUID();
    const reserved = await admin.rpc("collection_ai_reserve_v1", { p_actor: actor, p_study: studyId, p_request: id });
    if (reserved.error?.code === "42501") return response({ error: "Current Pro membership and Study administration are required." }, 403);
    if (reserved.error?.code === "BS004") return response({ error: "Instrument assistance spending allowance reached. Continue manually." }, 429);
    if (reserved.error || reserved.data !== true) return response({ error: "Instrument assistance is unavailable. Continue manually." }, 503);
    // Exactly one dispatch per successful reservation; no retries, tools, or
    // automatic retrieval of Study data. Unknown costs keep the reservation.
    const remote = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(25000), headers: { Authorization: `Bearer ${config.key}`, "OpenAI-Project": config.project, "Content-Type": "application/json" }, body: JSON.stringify(providerBody(input)) });
    if (!remote.ok) return response({ error: "Instrument assistance did not complete. Continue manually or make a new request later." }, 503);
    const result = parseProviderResponse(await remote.json());
    const settled = await admin.rpc("collection_ai_settle_v1", { p_request: id, p_input: result.usage.input, p_output: result.usage.output });
    if (settled.error || settled.data !== true) return response({ error: "Instrument assistance could not be reconciled. Continue manually." }, 503);
    if (!result.definition) return response({ error: "No valid instrument suggestion was returned. Your draft has not changed." }, 422);
    return response({ definition: result.definition }, 200);
  } catch { return response({ error: "Instrument assistance is temporarily unavailable. Your draft has not changed." }, 503); }
}
