import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { MAX_TRANSFER_OBJECT_BYTES, RESEARCH_TRANSFER_BUCKET, transferStoragePath, uploadTransferObject } from "@/lib/research-transfer/storage";

const DEV = "https://kfrfemqoalzxwzecyjjf.supabase.co";
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
function makeClient(url: string, key: string) { return createClient(url, key, options); }
type Client = ReturnType<typeof makeClient>;
type Snapshot = { planCode: string; limits: { activeStudies: number; storageBytes: number; randomizationCapacity: number }; usage: { activeStudies: number; readyStorageBytes: number; reservedStorageBytes: number } };
function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}
function checked<T extends { error: { message: string; code?: string } | null }>(result: T, operation: string): T {
  if (result.error) throw new Error(`${operation}: ${result.error.code ?? ""} ${result.error.message}`);
  return result;
}
async function membership(client: Client): Promise<Snapshot> {
  return checked(await client.rpc("get_my_membership_v1"), "Read own membership").data as Snapshot;
}

describe("Development membership and resource enforcement", () => {
  let a: Client, b: Client, anon: Client;
  let aId: string, bId: string, bEmail: string;
  beforeAll(async () => {
    if (required("BLINDSTATS_IT_CONFIRM") !== "DEVELOPMENT_ONLY" || required("BLINDSTATS_IT_SUPABASE_URL").replace(/\/$/, "") !== DEV) throw new Error("Development-only guard failed.");
    const key = required("BLINDSTATS_IT_SUPABASE_PUBLISHABLE_KEY");
    if (!key.startsWith("sb_publishable_")) throw new Error("Expected Development publishable key.");
    const aEmail = required("BLINDSTATS_IT_A_EMAIL");
    bEmail = required("BLINDSTATS_IT_B_EMAIL");
    if (aEmail.toLowerCase() === bEmail.toLowerCase()) throw new Error("Two distinct synthetic Development accounts required.");
    a = makeClient(DEV, key); b = makeClient(DEV, key); anon = makeClient(DEV, key);
    aId = checked(await a.auth.signInWithPassword({ email: aEmail, password: required("BLINDSTATS_IT_A_PASSWORD") }), "Sign in A").data.user!.id;
    bId = checked(await b.auth.signInWithPassword({ email: bEmail, password: required("BLINDSTATS_IT_B_PASSWORD") }), "Sign in B").data.user!.id;
    expect(aId).not.toBe(bId);
    expect((await membership(a)).planCode).toBe("free");
    expect((await membership(b)).planCode).toBe("free");
  });
  async function findStudies(names: string[]) {
    return checked(await a.from("studies").select("id,name").eq("created_by", aId).in("name", names), "Read synthetic Studies").data ?? [];
  }
  async function archive(names: string[]) {
    for (const row of await findStudies(names)) checked(await a.from("studies").update({ lifecycle: "archived" }).eq("id", row.id), "Archive synthetic Study");
  }
  it("enforces direct bulk and concurrent creation, atomic rollback, restore and self-only membership", async () => {
    const initial = await membership(a);
    expect(initial.limits).toEqual({ activeStudies: 3, storageBytes: 104857600, randomizationCapacity: 1000 });
    expect((await anon.rpc("get_my_membership_v1")).error).not.toBeNull();
    const slots = initial.limits.activeStudies - initial.usage.activeStudies;
    if (slots < 1) throw new Error("Choose a synthetic Free A account with at least one available active Study slot. Do not archive real research for a test.");
    const prefix = `[INTEGRATION TEST] v49 ${randomUUID()}`;
    const names = Array.from({ length: slots + 1 }, (_, i) => `${prefix} ${i}`);
    try {
      expect((await a.from("studies").insert(names.map(name => ({ name })))).error?.code).toBe("BS001");
      expect(await findStudies(names)).toHaveLength(0);
      const race = await Promise.all(names.map(name => a.from("studies").insert({ name })));
      expect(race.filter(x => !x.error)).toHaveLength(slots);
      expect(race.filter(x => x.error?.code === "BS001")).toHaveLength(1);
      expect((await membership(a)).usage.activeStudies).toBe(3);
      const created = await findStudies(names);
      expect(created).toHaveLength(slots);
      expect((await b.from("studies").select("id").eq("id", created[0].id)).data).toEqual([]);
      checked(await a.from("studies").update({ lifecycle: "archived" }).eq("id", created[0].id), "Archive one");
      expect((await membership(a)).usage.activeStudies).toBe(2);
      checked(await a.from("studies").update({ lifecycle: "active" }).eq("id", created[0].id), "Restore one");
      expect((await membership(a)).usage.activeStudies).toBe(3);
    } finally { await archive(names); }
    expect((await membership(a)).usage.activeStudies).toBe(initial.usage.activeStudies);
  });

  it("accounts for actual ready bytes and pending reservations, denies unregistered/abandoned uploads, and serializes pooled reservations across Studies", async () => {
    const initial = await membership(a), initialB = await membership(b);
    const slots = initial.limits.activeStudies - initial.usage.activeStudies;
    if (slots < 2 || initial.limits.storageBytes - initial.usage.readyStorageBytes - initial.usage.reservedStorageBytes < 2 * MAX_TRANSFER_OBJECT_BYTES) {
      throw new Error("Choose a synthetic Free A account with two active Study slots and at least 8 MiB free storage. Do not remove existing research for this test.");
    }
    const prefix = `[INTEGRATION TEST] v49 storage ${randomUUID()}`;
    const names = [`${prefix} one`, `${prefix} two`];
    const pending = new Set<string>();
    try {
      checked(await a.from("studies").insert(names.map(name => ({ name }))), "Create sponsored Studies");
      const studies = await findStudies(names);
      expect(studies).toHaveLength(2);
      for (const study of studies) checked(await a.rpc("assign_blinded_analyst_by_email", { p_study_id: study.id, p_email: bEmail }), "Assign analyst");
      const bytes = new TextEncoder().encode("Synthetic v49 storage quota fixture\n");
      const hash = createHash("sha256").update(bytes).digest("hex");
      const args = (study: string, filename: string) => ({ p_study_id: study, p_workflow_id: null, p_recipient_id: bId, p_file_purpose: "supporting", p_artifact_id: null, p_filename: filename, p_plaintext_sha256: hash, p_plaintext_byte_length: bytes.length, p_transfer_mode: "managed_at_rest_v1" });
      const firstArgs = args(studies[0].id, "fixture.txt");
      const first = checked(await a.rpc("initiate_research_file", firstArgs), "Reserve file").data as string;
      pending.add(first);
      expect(checked(await a.rpc("initiate_research_file", firstArgs), "Retry reservation").data).toBe(first);
      expect((await membership(a)).usage.reservedStorageBytes).toBe(initial.usage.reservedStorageBytes + MAX_TRANSFER_OBJECT_BYTES);
      const unregisteredPath = transferStoragePath(studies[0].id, randomUUID());
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" });
      expect((await a.storage.from(RESEARCH_TRANSFER_BUCKET).upload(unregisteredPath, blob, { upsert: false })).error).not.toBeNull();
      await uploadTransferObject(a, transferStoragePath(studies[0].id, first), bytes);
      checked(await a.rpc("complete_research_file", { p_transfer_id: first, p_object_sha256: hash, p_object_byte_length: bytes.length, p_envelope: { version: "v47-managed-atrest-1" } }), "Complete reserved file");
      pending.delete(first);
      expect((await membership(a)).usage).toMatchObject({ readyStorageBytes: initial.usage.readyStorageBytes + bytes.length, reservedStorageBytes: initial.usage.reservedStorageBytes });
      expect((await membership(b)).usage).toEqual(initialB.usage);
      expect(checked(await b.rpc("authorize_research_transfer_download_v2", { p_transfer_id: first }), "Authorized download").data).toMatchObject({ byteLength: bytes.length });
      expect((await a.rpc("authorize_research_transfer_download_v2", { p_transfer_id: first })).error).not.toBeNull();

      // Fill all but one available reservation; race the final two on distinct
      // Studies. No physical objects are created for these pending fixtures.
      const remaining = Math.floor((initial.limits.storageBytes - initial.usage.readyStorageBytes - initial.usage.reservedStorageBytes - bytes.length) / MAX_TRANSFER_OBJECT_BYTES);
      expect(remaining).toBeGreaterThanOrEqual(1);
      for (let i = 0; i < remaining - 1; i++) {
        pending.add(checked(await a.rpc("initiate_research_file", args(studies[i % 2].id, `reservation-${i}.txt`)), "Fill quota fixture").data as string);
      }
      const last = await Promise.all(studies.map((s, i) => a.rpc("initiate_research_file", args(s.id, `race-${i}.txt`))));
      for (const result of last) if (!result.error) pending.add(result.data as string);
      expect(last.filter(x => !x.error)).toHaveLength(1);
      expect(last.filter(x => x.error?.code === "BS001")).toHaveLength(1);
      const winnerIndex = last.findIndex(x => !x.error);
      const winner = last[winnerIndex].data as string;
      checked(await a.rpc("abandon_research_file", { p_transfer_id: winner }), "Abandon unuploaded reservation");
      pending.delete(winner);
      expect((await a.storage.from(RESEARCH_TRANSFER_BUCKET).upload(transferStoragePath(studies[winnerIndex].id, winner), blob, { upsert: false })).error).not.toBeNull();
      const replacement = checked(await a.rpc("initiate_research_file", args(studies[1 - winnerIndex].id, "replacement.txt")), "Use released reservation").data as string;
      pending.add(replacement);
      // Retained ready bytes continue to count after archival.
      checked(await a.from("studies").update({ lifecycle: "archived" }).eq("id", studies[0].id), "Archive Study with retained data");
      expect((await membership(a)).usage.readyStorageBytes).toBe(initial.usage.readyStorageBytes + bytes.length);
      expect(checked(await b.rpc("authorize_research_transfer_download_v2", { p_transfer_id: first }), "Archived authorized download").data).toMatchObject({ byteLength: bytes.length });
    } finally {
      // Never delete ready files/audit records; only abandon this run's pending transfers.
      for (const transferId of pending) checked(await a.rpc("abandon_research_file", { p_transfer_id: transferId }), "Abandon synthetic pending reservation");
      await archive(names);
    }
    expect((await membership(a)).usage.reservedStorageBytes).toBe(initial.usage.reservedStorageBytes);
  });
});
