import { Buffer } from "node:buffer";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { RANDOMIZATION_ENGINE_VERSION, type RandomizationPlan } from "@/lib/randomization/plan";
import { generateSecureRandomization } from "@/lib/randomization/server";

const DEVELOPMENT_URL = "https://kfrfemqoalzxwzecyjjf.supabase.co";
const caps = ["randomization.configure", "randomization.assign", "randomization.release", "randomization.reveal", "randomization.review"];
const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
function makeClient(url: string, key: string) { return createClient(url, key, options); }
type Client = ReturnType<typeof makeClient>;
type ErrorResult = { error: { code?: string; message?: string } | null };
function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for Development-only integration testing.`);
  return value;
}
function checked<T extends ErrorResult>(result: T, operation: string): T {
  if (result.error) throw new Error(`${operation} failed (${result.error.code ?? "unknown"}): ${result.error.message ?? ""}`);
  return result;
}
function plan(capacity = 6): RandomizationPlan {
  return { engineVersion: RANDOMIZATION_ENGINE_VERSION, armIds: ["A", "B"], method: { kind: "complete" }, strata: [
    { id: "north", capacity, fixedCounts: [Math.floor(capacity / 2), Math.ceil(capacity / 2)] },
    { id: "south", capacity: 2, fixedCounts: [1, 1] },
  ] };
}
const unit = (unitId: string, stratumId = "north") => ({ unitId, stratumId });
const setup = (studyId: string, email: string, capabilities: string[]) => ({ p_study_id: studyId, p_email: email, p_capabilities: capabilities });
const assignment = (workflowId: string, eventId: string, roster: ReturnType<typeof unit>[]) => ({ p_workflow_id: workflowId, p_event_id: eventId, p_roster: roster });
const disclosure = (workflowId: string, grantId: string, recipientId: string, unitIds: string[]) => ({ p_workflow_id: workflowId, p_grant_id: grantId, p_recipient_id: recipientId, p_unit_ids: unitIds });
const revelation = (workflowId: string, eventId: string, grantId: string, unitIds: string[]) => ({ p_workflow_id: workflowId, p_event_id: eventId, p_grant_id: grantId, p_unit_ids: unitIds });
const certificate = (workflowId: string, eventId: string, kind: string) => ({ p_workflow_id: workflowId, p_event_id: eventId, p_kind: kind });

describe("Development randomization governance", () => {
  let a: Client, b: Client, admin: Client, anon: Client;
  let aId: string, bId: string, aEmail: string, bEmail: string;
  let studyIds: string[] = [];
  beforeAll(async () => {
    // All guards precede any network operation. Admin is used ONLY for the same
    // activation RPC as the Next server, never for ordinary research operations.
    if (required("BLINDSTATS_IT_CONFIRM") !== "DEVELOPMENT_ONLY" || required("BLINDSTATS_IT_SUPABASE_URL").replace(/\/$/, "") !== DEVELOPMENT_URL) throw new Error("Development-only guard failed.");
    const key = required("BLINDSTATS_IT_SUPABASE_PUBLISHABLE_KEY");
    if (!key.startsWith("sb_publishable_")) throw new Error("Expected Development publishable key.");
    const secret = required("BLINDSTATS_IT_SUPABASE_SERVICE_ROLE_KEY");
    if (!secret.startsWith("sb_secret_")) {
      try {
        const parts = secret.split(".");
        const payload = JSON.parse(Buffer.from(parts[1] ?? "", "base64url").toString("utf8"));
        if (parts.length !== 3 || payload.role !== "service_role" || payload.ref !== "kfrfemqoalzxwzecyjjf") throw new Error();
      } catch { throw new Error("Expected a Development-only server secret/service-role key."); }
    }
    aEmail = required("BLINDSTATS_IT_A_EMAIL"); bEmail = required("BLINDSTATS_IT_B_EMAIL");
    if (aEmail.toLowerCase() === bEmail.toLowerCase()) throw new Error("Two distinct Development accounts required.");
    const aPassword = required("BLINDSTATS_IT_A_PASSWORD"), bPassword = required("BLINDSTATS_IT_B_PASSWORD");
    a = makeClient(DEVELOPMENT_URL, key); b = makeClient(DEVELOPMENT_URL, key);
    anon = makeClient(DEVELOPMENT_URL, key); admin = makeClient(DEVELOPMENT_URL, secret);
    aId = checked(await a.auth.signInWithPassword({ email: aEmail, password: aPassword }), "Sign in A").data.user?.id ?? "";
    bId = checked(await b.auth.signInWithPassword({ email: bEmail, password: bPassword }), "Sign in B").data.user?.id ?? "";
    expect(aId).toBeTruthy(); expect(bId).toBeTruthy(); expect(aId).not.toBe(bId);
  });
  async function newStudy() {
    const name = `[INTEGRATION TEST] v48 randomization ${randomUUID()}`;
    checked(await a.from("studies").insert({ name, description: "Synthetic randomization governance test; retain archived audit records." }), "Create Study");
    const id = checked(await a.from("studies").select("id").eq("name", name).eq("created_by", aId).single(), "Read Study").data?.id;
    if (!id) throw new Error("Study ID missing.");
    studyIds.push(id);
    checked(await a.rpc("set_randomization_capabilities_v1", setup(id, aEmail, caps)), "Provision Study manager randomization capabilities");
    return id as string;
  }
  async function activate(studyId: string, design = plan()) {
    const workflowId = randomUUID();
    const generated = generateSecureRandomization(design);
    const args = { p_study_id: studyId, p_actor_id: aId, p_workflow_id: workflowId, p_plan: generated.plan, p_sequences: generated.sequences, p_salt: randomBytes(32).toString("hex") };
    const result = checked(await admin.rpc("activate_randomization_v1", args), "Activate server-generated plan").data;
    return { workflowId, args, result, generated };
  }
  afterEach(async () => {
    // The immutable records intentionally prevent deletion. Follow the existing
    // integration convention: archive only the synthetic Studies just created.
    for (const id of studyIds) checked(await a.from("studies").update({ lifecycle: "archived" }).eq("id", id), "Archive synthetic Study");
    studyIds = [];
  });

  it("restricts activation to the trusted server and verified configurator; freezes one committed plan", async () => {
    const studyId = await newStudy();
    expect((await b.rpc("get_randomization_workflow_v1", { p_study_id: studyId })).error).not.toBeNull();
    expect((await b.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, caps))).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.assign"])), "Provision assign-only member");
    const { workflowId, args, result } = await activate(studyId);
    expect(result).toEqual({ workflowId, activatedAt: expect.any(String), planVersion: 1, commitment: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect((await a.rpc("activate_randomization_v1", { ...args, p_workflow_id: randomUUID() })).error).not.toBeNull();
    expect((await anon.rpc("activate_randomization_v1", args)).error).not.toBeNull();
    expect((await admin.rpc("activate_randomization_v1", { ...args, p_actor_id: bId })).error).not.toBeNull();
    expect((await admin.rpc("activate_randomization_v1", { ...args, p_workflow_id: randomUUID() })).error).not.toBeNull();
    expect((await admin.rpc("activate_randomization_v1", { ...args, p_plan: plan(4) })).error).not.toBeNull();
    const retry = checked(await admin.rpc("activate_randomization_v1", { ...args, p_salt: randomBytes(32).toString("hex"), p_sequences: generateSecureRandomization(plan()).sequences }), "Retry activation").data;
    expect(retry).toEqual(result);
    const config = checked(await a.rpc("get_randomization_workflow_v1", { p_study_id: studyId }), "Read committed configuration").data;
    expect(config.plan).toEqual(args.p_plan);
    const redacted = checked(await b.rpc("get_randomization_workflow_v1", { p_study_id: studyId }), "Read assignment-only status").data;
    expect(redacted.plan).toBeNull();
    expect(redacted.strata).toEqual([{ id: "north", capacity: 6, assignedCount: 0 }, { id: "south", capacity: 2, assignedCount: 0 }]);
    expect(JSON.stringify(redacted)).not.toMatch(/armIds|fixedCounts|commitment_preimage|salt|positions|sequences/);
    expect((await a.schema("blindstats_randomization").from("positions").select("*")).error).not.toBeNull();
    expect((await a.schema("blindstats_randomization").from("workflows").select("*")).error).not.toBeNull();
    expect((await anon.rpc("get_randomization_workflow_v1", { p_study_id: studyId })).error).not.toBeNull();
    const assignmentOnlyEvent = randomUUID();
    const assigned = checked(await b.rpc("assign_randomization_v1", assignment(workflowId, assignmentOnlyEvent, [unit("B1")])), "Assign without reveal capability").data;
    expect(assigned.assignedBy).toBe(bId); expect(JSON.stringify(assigned)).not.toContain("armId");
    expect((await b.rpc("reveal_randomization_v1", revelation(workflowId, randomUUID(), randomUUID(), ["B1"]))).error).not.toBeNull();
    expect(checked(await b.rpc("get_randomization_certificate_v1", certificate(workflowId, assignmentOnlyEvent, "assignment")), "Assign-only certificate").data).toEqual(assigned);
    const otherStudy = await newStudy();
    const other = await activate(otherStudy);
    expect((await b.rpc("assign_randomization_v1", assignment(other.workflowId, randomUUID(), [unit("B2")]))).error).not.toBeNull();
    expect((await b.rpc("get_randomization_certificate_v1", certificate(other.workflowId, assignmentOnlyEvent, "assignment"))).error).not.toBeNull();
  });

  it("assigns ordered batches without disclosing outcomes; rolls back invalid batches and consumes each position once under concurrency", async () => {
    const studyId = await newStudy();
    const { workflowId, generated } = await activate(studyId, plan(5));
    const eventId = randomUUID(), roster = [unit("P1"), unit("S1", "south"), unit("P2")];
    const same = assignment(workflowId, eventId, roster);
    const retries = await Promise.all([a.rpc("assign_randomization_v1", same), a.rpc("assign_randomization_v1", same)]);
    const first = checked(retries[0], "First batch").data;
    expect(checked(retries[1], "Concurrent identical retry").data).toEqual(first);
    expect(first.units).toEqual(roster);
    expect(JSON.stringify(first)).not.toMatch(/armId|position|sequences/);
    expect((await a.rpc("assign_randomization_v1", assignment(workflowId, eventId, [unit("DIFFERENT")]))).error).not.toBeNull();
    expect((await a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P1", "south")]))).error).not.toBeNull();
    expect((await a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("X"), unit("X")]))).error).not.toBeNull();
    expect((await a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("X", "nonexistent")]))).error).not.toBeNull();
    // South only has one slot left. Both roster entries and the event must roll back.
    const over = randomUUID();
    expect((await a.rpc("assign_randomization_v1", assignment(workflowId, over, [unit("P3"), unit("S2", "south"), unit("S3", "south")]))).error).not.toBeNull();
    expect((await a.rpc("get_randomization_certificate_v1", certificate(workflowId, over, "assignment"))).error).not.toBeNull();
    checked(await a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P3"), unit("S2", "south")])), "Assign after rollback");
    const duplicateRace = await Promise.all([a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P4")])), a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P4")]))]);
    expect(duplicateRace.filter((x) => !x.error)).toHaveLength(1);
    const lastRace = await Promise.all([a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P5a")])), a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P5b")]))]);
    expect(lastRace.filter((x) => !x.error)).toHaveLength(1);
    const winner = lastRace[0].error ? "P5b" : "P5a";
    const ids = ["P1", "P2", "P3", "P4", winner, "S1", "S2"];
    const grantId = randomUUID();
    checked(await a.rpc("authorize_randomization_disclosure_v1", disclosure(workflowId, grantId, aId, ids)), "Authorize allocated roster");
    const revealed = checked(await a.rpc("reveal_randomization_v1", revelation(workflowId, randomUUID(), grantId, ids)), "Reveal actual committed sequence").data;
    expect(revealed.units.map((u: { armId: string }) => u.armId)).toEqual([...generated.sequences[0].armIds, ...generated.sequences[1].armIds]);
    const history = checked(await a.rpc("get_randomization_workflow_v1", { p_study_id: studyId }), "Read final capacity").data;
    expect(history.strata.map((s: { assignedCount: number }) => s.assignedCount)).toEqual([5, 2]);
    expect(history.assignments).toHaveLength(4);
    expect(checked(await a.rpc("get_randomization_certificate_v1", certificate(workflowId, eventId, "assignment")), "Redownload assignment record").data).toEqual(first);
  });

  it("separates disclosure authorization and recipient-specific retrieval; preserves timestamps and prevents unauthorized certificates", async () => {
    const studyId = await newStudy();
    const { workflowId } = await activate(studyId);
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.reveal"])), "Provision reveal-only member");
    const eventId = randomUUID();
    checked(await a.rpc("assign_randomization_v1", assignment(workflowId, eventId, [unit("P1"), unit("P2"), unit("P3")])), "Assign concealed roster");
    expect((await b.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("X")]))).error).not.toBeNull();
    expect((await b.rpc("authorize_randomization_disclosure_v1", disclosure(workflowId, randomUUID(), bId, ["P1"]))).error).not.toBeNull();
    expect((await b.rpc("get_randomization_certificate_v1", certificate(workflowId, eventId, "assignment"))).error).not.toBeNull();
    const grantId = randomUUID();
    const authArgs = disclosure(workflowId, grantId, bId, ["P1", "P2"]);
    const grant = checked(await a.rpc("authorize_randomization_disclosure_v1", authArgs), "Authorize B").data;
    expect(checked(await a.rpc("authorize_randomization_disclosure_v1", authArgs), "Retry authorization").data).toEqual(grant);
    expect(JSON.stringify(grant)).not.toContain("armId");
    const before = checked(await b.rpc("get_randomization_workflow_v1", { p_study_id: studyId }), "Read B pending disclosure").data;
    expect(before.revelations).toEqual([]); expect(before.assignments).toEqual([]);
    expect(before.grants).toHaveLength(1); expect(before.grants[0].available).toBe(true);
    expect(JSON.stringify(before)).not.toContain("armId");
    const reId = randomUUID();
    expect((await a.rpc("reveal_randomization_v1", revelation(workflowId, reId, grantId, ["P1"]))).error).not.toBeNull();
    expect((await b.rpc("reveal_randomization_v1", revelation(workflowId, reId, grantId, ["P1", "P3"]))).error).not.toBeNull();
    const reArgs = revelation(workflowId, reId, grantId, ["P1"]);
    const concurrent = await Promise.all([b.rpc("reveal_randomization_v1", reArgs), b.rpc("reveal_randomization_v1", reArgs)]);
    const first = checked(concurrent[0], "First individual revelation").data;
    expect(checked(concurrent[1], "Concurrent revelation retry").data).toEqual(first);
    expect(first.recipientId).toBe(bId); expect(first.authorizedAt).toBe(grant.authorizedAt);
    expect(first.units).toHaveLength(1); expect(first.units[0].unitId).toBe("P1");
    expect(first.units[0].firstRevealedAt).toBe(first.revealedAt);
    expect(first.units[0].recipientFirstRevealedAt).toBe(first.revealedAt);
    expect((await b.rpc("reveal_randomization_v1", revelation(workflowId, reId, grantId, ["P2"]))).error).not.toBeNull();
    const second = checked(await b.rpc("reveal_randomization_v1", revelation(workflowId, randomUUID(), grantId, ["P2", "P1"])), "Batch revelation with overlap").data;
    expect(second.units.map((u: { unitId: string }) => u.unitId)).toEqual(["P2", "P1"]);
    expect(second.units[1].armId).toBe(first.units[0].armId);
    expect(second.units[1].recipientFirstRevealedAt).toBe(first.revealedAt);
    expect(second.units[0].recipientFirstRevealedAt).toBe(second.revealedAt);
    const otherGrant = randomUUID();
    checked(await a.rpc("authorize_randomization_disclosure_v1", disclosure(workflowId, otherGrant, aId, ["P1"])), "Authorize second recipient");
    const other = checked(await a.rpc("reveal_randomization_v1", revelation(workflowId, randomUUID(), otherGrant, ["P1"])), "Reveal to second recipient").data;
    expect(other.units[0].armId).toBe(first.units[0].armId);
    expect(other.units[0].firstRevealedAt).toBe(first.revealedAt);
    expect(other.units[0].recipientFirstRevealedAt).toBe(other.revealedAt);
    expect((await a.rpc("get_randomization_certificate_v1", certificate(workflowId, reId, "revelation"))).error).not.toBeNull();
    const audit = checked(await a.rpc("get_randomization_workflow_v1", { p_study_id: studyId }), "Review redacted audit").data;
    expect(audit.revelations).toHaveLength(3);
    expect(JSON.stringify(audit.revelations)).not.toMatch(/armId|certificate/);
    expect(checked(await b.rpc("get_randomization_certificate_v1", certificate(workflowId, reId, "revelation")), "Retrieve original certificate").data).toEqual(first);
    const revokeArgs = { p_workflow_id: workflowId, p_grant_id: grantId };
    const revoked = checked(await a.rpc("revoke_randomization_disclosure_v1", revokeArgs), "Revoke disclosure").data;
    expect(checked(await a.rpc("revoke_randomization_disclosure_v1", revokeArgs), "Retry revocation").data).toEqual(revoked);
    expect((await b.rpc("get_randomization_certificate_v1", certificate(workflowId, reId, "revelation"))).error).not.toBeNull();
    expect((await b.rpc("reveal_randomization_v1", reArgs)).error).not.toBeNull();
    const newGrant = randomUUID();
    checked(await a.rpc("authorize_randomization_disclosure_v1", disclosure(workflowId, newGrant, bId, ["P1"])), "Explicit reauthorization");
    const reauthorizedId = randomUUID();
    const reauthorized = checked(await b.rpc("reveal_randomization_v1", revelation(workflowId, reauthorizedId, newGrant, ["P1"])), "Reveal after reauthorization").data;
    expect(reauthorized.units[0].recipientFirstRevealedAt).toBe(first.revealedAt);
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, [])), "Remove reveal capability");
    expect((await b.rpc("get_randomization_certificate_v1", certificate(workflowId, reauthorizedId, "revelation"))).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.reveal"])), "Restore capability without restoring old grants");
    expect((await b.rpc("get_randomization_certificate_v1", certificate(workflowId, reauthorizedId, "revelation"))).error).not.toBeNull();
    expect((await b.rpc("reveal_randomization_v1", revelation(workflowId, randomUUID(), newGrant, ["P1"]))).error).not.toBeNull();
    const after = checked(await b.rpc("get_randomization_workflow_v1", { p_study_id: studyId }), "Read historical disclosures").data;
    expect(after.revelations).toHaveLength(3); expect(after.grants.every((g: { available: boolean }) => !g.available)).toBe(true);
    // Prior in-system revelation cannot be erased by changing roles.
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, [])), "Remove randomization responsibilities");
    expect((await a.rpc("assign_blinded_analyst_by_email", { p_study_id: studyId, p_email: bEmail })).error).not.toBeNull();
  });

  it("preserves the existing narrow analyst role and prevents accidental removal of randomization responsibilities", async () => {
    const studyId = await newStudy();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.assign"])), "Provision assign-only member");
    expect((await a.rpc("assign_blinded_analyst_by_email", { p_study_id: studyId, p_email: bEmail })).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, [])), "Resolve assignment responsibilities explicitly");
    checked(await a.rpc("assign_blinded_analyst_by_email", { p_study_id: studyId, p_email: bEmail }), "Assign legacy blinded analyst");
    const previous = checked(await b.from("study_capabilities").select("capability").eq("study_id", studyId).eq("user_id", bId), "Check unchanged analyst permissions").data ?? [];
    expect(previous.map((x) => x.capability).sort()).toEqual(["analysis.lock", "unblinded.receive", "unblinding.request"]);
    expect((await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.reveal"]))).error).not.toBeNull();
    expect((await a.from("study_capabilities").insert({ study_id: studyId, user_id: bId, capability: "randomization.reveal" })).error).not.toBeNull();
    const { workflowId } = await activate(studyId);
    checked(await a.from("studies").update({ lifecycle: "archived" }).eq("id", studyId), "Archive Study");
    expect((await a.rpc("assign_randomization_v1", assignment(workflowId, randomUUID(), [unit("P1")]))).error).not.toBeNull();
  });

  it("restricts the randomization member directory to permission managers and disclosure authorizers", async () => {
    const studyId = await newStudy();
    const otherStudyId = await newStudy();
    const args = { p_study_id: studyId };
    expect((await anon.rpc("list_randomization_members_v1", args)).error).not.toBeNull();
    expect((await b.rpc("list_randomization_members_v1", args)).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.reveal"])), "Add recipient");
    const manager = checked(await a.rpc("list_randomization_members_v1", args), "Manager directory").data;
    expect(manager).toHaveLength(2);
    expect(manager.find((m: {userId: string})=>m.userId===bId)).toMatchObject({email:bEmail.toLowerCase(),canReveal:true,capabilities:["randomization.reveal"]});
    expect((await b.rpc("list_randomization_members_v1", args)).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.release"])), "Provision release only");
    const release = checked(await b.rpc("list_randomization_members_v1", args), "Releaser directory").data;
    expect(release).toEqual([{userId:aId,email:aEmail.toLowerCase(),canReveal:true,capabilities:[]}]);
    expect((await b.rpc("list_randomization_members_v1", {p_study_id:otherStudyId})).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, aEmail, ["randomization.configure"])), "Remove recipient permission");
    expect(checked(await b.rpc("list_randomization_members_v1", args), "No eligible recipients").data).toEqual([]);
  });

  it("returns only activation status to eligible Study card users, including managers without randomization capabilities", async () => {
    const studyId = await newStudy();
    const otherStudyId = await newStudy();
    const args = { p_study_id: studyId };
    const rpc = "get_randomization_activation_status_v1";
    expect((await anon.rpc(rpc, args)).error).not.toBeNull();
    expect((await b.rpc(rpc, args)).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, aEmail, [])), "Manager without randomization capabilities");
    expect(checked(await a.rpc(rpc, args), "Manager unactivated status").data).toBe(false);
    expect((await a.rpc("get_randomization_workflow_v1", args)).error).not.toBeNull();
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, aEmail, caps)), "Restore configuration access");
    await activate(studyId);
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, aEmail, [])), "Manager status only");
    expect(checked(await a.rpc(rpc, args), "Manager activated status").data).toBe(true);
    expect((await a.rpc("get_randomization_workflow_v1", args)).error).not.toBeNull();
    for (const cap of caps) {
      checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, [cap])), "Provision one randomization capability");
      expect(checked(await b.rpc(rpc, args), "Randomization member status").data).toBe(true);
      expect((await b.rpc(rpc, { p_study_id: otherStudyId })).error).not.toBeNull();
    }
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, [])), "Remove randomization capabilities");
    expect((await b.rpc(rpc, args)).error).not.toBeNull();
    checked(await a.from("studies").update({ lifecycle: "archived" }).eq("id", studyId), "Archive Study");
    expect(checked(await a.rpc(rpc, args), "Archived activated status").data).toBe(true);
  });

  it("serializes linked enrollment corrections and assignment across authenticated sessions", async () => {
    const studyId = await newStudy();
    const { workflowId } = await activate(studyId);
    const scope = { p_study_id: studyId };
    const ins = randomUUID();
    const definition = { schemaVersion: 1, title: "Synthetic enrollment", items: [{ id: "score", label: "Score", type: "integer" }] };
    const first = { score: { state: "observed", value: 1 } };
    const corrected = { score: { state: "observed", value: 2 } };
    checked(await a.rpc("collection_publish_v1", { ...scope, p_instrument_id: ins, p_expected_version: 0, p_definition: definition }), "Publish synthetic enrollment");
    const u = checked(await a.rpc("collection_register_unit_v1", { ...scope, p_research_id: "P1", p_unit_type: "participant" }), "Enroll unit").data;
    const o = checked(await a.rpc("collection_create_occasion_v1", { ...scope, p_label: "Enrollment" }), "Create enrollment occasion").data;
    const t = checked(await a.rpc("collection_schedule_v1", { ...scope, p_unit_id: u, p_occasion_id: o, p_instrument_id: ins, p_version: 1 }), "Schedule enrollment").data;
    const task = { ...scope, p_task_id: t };
    checked(await a.rpc("collection_record_v1", { ...task, p_expected_revision: 0, p_answers: first }), "Record enrollment");
    checked(await a.rpc("collection_enable_assignment_link_v1", task), "Enable linkage");
    checked(await a.rpc("collection_commit_enrollment_v1", { ...task, p_expected_revision: 1, p_expected_decision_revision: 0, p_eligible: true, p_stratum_id: "north", p_eligibility_note: "Synthetic eligible" }), "Commit enrollment");
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.assign"])), "Grant separate assignment access");
    const eventId = randomUUID();
    const [assigned, correction] = await Promise.all([
      b.rpc("assign_randomization_v1", assignment(workflowId, eventId, [unit("P1")])),
      a.rpc("collection_record_v1", { ...task, p_expected_revision: 1, p_answers: corrected, p_reason: "Synthetic concurrent correction" }),
    ]);
    expect(checked(correction, "Concurrent correction").data).toBe(2);
    const status = checked(await a.rpc("collection_assignment_status_v1", task), "Read committed decision").data;
    expect(status.history[0].response_revision).toBe(1);
    expect(checked(await b.rpc("collection_ready_roster_v1", scope), "Read ready roster after race").data).toEqual([]);
    if (assigned.error) {
      expect(assigned.error.message).toContain("Linked assignment requires current committed enrollment");
      expect(status.history[0].assignment_id).toBeNull();
      checked(await a.rpc("collection_commit_enrollment_v1", { ...task, p_expected_revision: 2, p_expected_decision_revision: 1, p_eligible: true, p_stratum_id: "north", p_eligibility_note: "Corrected synthetic enrollment" }), "Recommit after correction");
      checked(await b.rpc("assign_randomization_v1", assignment(workflowId, eventId, [unit("P1")])), "Assign corrected enrollment");
    } else {
      expect(status.history[0].assignment_id).toBe(eventId);
      expect(assigned.data.units).toEqual([unit("P1")]);
      expect(JSON.stringify(assigned.data)).not.toContain("armId");
    }
    // Now race actual revelation against direct capability removal and a task
    // grant. If revelation wins, the account must never become a scoped collector.
    checked(await a.rpc("set_randomization_capabilities_v1", setup(studyId, bEmail, ["randomization.reveal"])), "Grant separate revelation access");
    const grantId = randomUUID();
    checked(await a.rpc("authorize_randomization_disclosure_v1", disclosure(workflowId, grantId, bId, ["P1"])), "Authorize synthetic allocation");
    const [revealed, scoped] = await Promise.all([
      b.rpc("reveal_randomization_v1", revelation(workflowId, randomUUID(), grantId, ["P1"])),
      (async () => {
        checked(await a.from("study_capabilities").delete().eq("study_id", studyId).eq("user_id", bId).eq("capability", "randomization.reveal"), "Remove revelation capability directly");
        return a.rpc("collection_grant_task_v1", { ...task, p_email: bEmail });
      })(),
    ]);
    if (!revealed.error) {
      expect(scoped.error?.message).toContain("prior allocation disclosure");
      expect((await b.rpc("collection_get_task_v1", task)).error).not.toBeNull();
    } else {
      expect(checked(scoped, "Collection-only grant after denied revelation").data).toBe(bId);
      expect(checked(await b.rpc("collection_get_task_v1", task), "Read assigned synthetic assessment").data.research_id).toBe("P1");
    }
  });
});
