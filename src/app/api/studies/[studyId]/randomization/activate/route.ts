import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { validateRandomizationPlan } from "@/lib/randomization/plan";
import { generateSecureRandomization } from "@/lib/randomization/server";
import { readProtocolReference, verifyProtocolProjection } from "@/lib/randomization/protocol-provenance-server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/;
const MAX_PLAN_BYTES = 2_000_000;

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

// Only authenticated configurators can request activation. The verified account,
// validated plan, server-generated sequence and salt are sent to a service-only
// RPC. Even a mistaken extra field in its response is never forwarded.
export async function POST(request: Request, { params }: { params: Promise<{ studyId: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return response({ error: "Cross-origin activation rejected." }, 403);
  const { studyId } = await params;
  if (!UUID.test(studyId)) return response({ error: "Study not found." }, 404);
  const user = await createClient();
  const { data: claims, error: authError } = await user.auth.getClaims();
  const actor = claims?.claims?.sub;
  if (authError || typeof actor !== "string" || !UUID.test(actor)) return response({ error: "Authentication required." }, 401);
  const { data: permitted, error: permissionError } = await user.rpc("has_study_capability", {
    target_study_id: studyId, target_capability: "randomization.configure",
  });
  if (permissionError || permitted !== true) return response({ error: "Randomization configuration not authorized." }, 403);
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return response({ error: "Randomization activation is not configured." }, 503);

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_PLAN_BYTES) return response({ error: "Randomization plan is too large." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
    if (Object.keys(body).some(key => !["plan", "workflowId", "protocolReference"].includes(key)) || !Object.hasOwn(body, "plan") || typeof body.workflowId !== "string" || !UUID.test(body.workflowId)) throw new Error();
  } catch {
    return response({ error: "Invalid activation request." }, 400);
  }
  let plan: ReturnType<typeof validateRandomizationPlan>;
  try {
    plan = validateRandomizationPlan(body.plan);
  } catch {
    return response({ error: "Invalid randomization plan." }, 400);
  }
  const quotaError = "The Study sponsor membership does not cover this randomization plan capacity.";
  const sponsorshipError = "This Study has no sponsoring account. Contact support before adding resources.";
  try {
    const { data: withinLimit, error: quotaCheckError } = await user.rpc("check_randomization_capacity_v1", {
      p_study_id: studyId, p_workflow_id: body.workflowId,
      p_plan: plan,
    });
    if (quotaCheckError?.code === "42501") return response({ error: "Randomization activation not authorized." }, 403);
    if (quotaCheckError?.code === "BS002") return response({ error: sponsorshipError }, 409);
    if (quotaCheckError || typeof withinLimit !== "boolean") return response({ error: "Unable to check the Study resource allowance. Try again." }, 503);
    if (!withinLimit) return response({ error: quotaError }, 409);
    const generated = generateSecureRandomization(plan);
    const { url } = getSupabaseConfig();
    const admin = createAdminClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    // Optional evidence must never obstruct otherwise valid independent activation.
    const ref = readProtocolReference(body.protocolReference, studyId, actor, secret);
    let evidence: { projection: unknown; provenance: NonNullable<ReturnType<typeof verifyProtocolProjection>> } | null = null;
    if (ref) {
      try {
        const source = await user.rpc("get_randomization_protocol_source_v1", { p_study_id: studyId, p_source: ref.source });
        const provenance = !source.error ? verifyProtocolProjection(ref, source.data) : null;
        if (provenance) evidence = {projection: source.data, provenance};
      } catch { /* Original source unavailable; independent activation remains possible. */ }
    }
    const args = {
      p_study_id: studyId, p_actor_id: actor, p_workflow_id: body.workflowId,
      p_plan: generated.plan, p_sequences: generated.sequences, p_salt: randomBytes(32).toString("hex"),
    };
    const { data, error } = evidence
      ? await admin.rpc("activate_randomization_with_protocol_v1", {...args, p_projection: evidence.projection, p_provenance: evidence.provenance})
      : await admin.rpc("activate_randomization_v1", args);
    if (error?.code === "BS001") return response({ error: quotaError }, 409);
    if (error?.code === "BS002") return response({ error: sponsorshipError }, 409);
    if (error?.code === "42501") return response({ error: "Randomization activation not authorized." }, 403);
    if (error || !data || typeof data !== "object" || data.workflowId !== body.workflowId.toLowerCase() ||
        data.planVersion !== 1 || typeof data.activatedAt !== "string" || typeof data.commitment !== "string" || !HASH.test(data.commitment)) {
      return response({ error: "Unable to activate the plan. Check the workflow status before retrying." }, 409);
    }
    return response({ workflowId: data.workflowId, activatedAt: data.activatedAt, planVersion: 1, commitment: data.commitment });
  } catch {
    return response({ error: "Unable to confirm activation. Check the workflow status before retrying." }, 503);
  }
}
