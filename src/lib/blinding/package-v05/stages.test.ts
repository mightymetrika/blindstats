import { it } from "vitest";
import assert from "node:assert/strict";
import type { DatasetFormatAdapter, ResearchDataset } from "../../datasets/types";
import { createDatasetPackage, openDatasetPackageMapping } from "./package";
import { verifyBlindedPackage } from "./receipt";
import { createPackageAnalysisLock, packageBlindingReference, verifyLockedArtifacts } from "./analysis-lock";
import { prepareResearchFile, verifyDeliveredResearchFile, MANAGED_FILE_VERSION, type ResearchFileRecord } from "../../research-transfer/research-files";

const encode = (s: string) => new TextEncoder().encode(s);
// Fixture only. No quoting or embedded separators.
const adapter: DatasetFormatAdapter = {
  format: "csv", extension: "csv",
  parse(bytes) {
    const [header, ...rows] = new TextDecoder().decode(bytes).split("\n");
    return { variables: header.split(",").map((name, i) => ({ id: "v" + i, name })),
      rows: rows.map(row => row.split(",")) };
  },
  serialize(data) { return encode([data.variables.map(v => v.name), ...data.rows].map(r => r.join(",")).join("\n")); },
};
const generate = (source: string) => createDatasetPackage([
  { datasetId: "d1", bytes: encode(source), adapter, outputFilename: "study_blinded.csv" },
], [{ members: [{ datasetId: "d1", variableId: "v2" }] }]);

async function simulateDelivery(p: Awaited<ReturnType<typeof generate>>, workflowId: string, recipientId: string) {
  const file = p.files[0];
  const packageDelivery = { workflowId, transformationId: p.receipt.transformationId, datasets: p.receipt.manifest.datasets };
  const delivery = { studyId: "study", recipientId, protection: "managed_at_rest_v1" as const, packageDelivery };
  const prepared = await prepareResearchFile(file.filename, file.bytes, "package_dataset", delivery.protection, packageDelivery);
  const record: ResearchFileRecord = { id: workflowId + "-transfer", filename: file.filename, sender_id: "custodian",
    recipient_id: recipientId, state: "ready", file_purpose: "package_dataset", artifact_id: prepared.artifactId,
    plaintext_sha256: prepared.sha256, plaintext_byte_length: file.bytes.length, ciphertext_sha256: prepared.sha256,
    ciphertext_byte_length: file.bytes.length, envelope: { version: MANAGED_FILE_VERSION }, transfer_mode: delivery.protection,
    created_at: p.receipt.createdAt, ready_at: p.receipt.createdAt, abandoned_at: null };
  const read = () => verifyDeliveredResearchFile(record, delivery, prepared.bytes, null, "");
  const downloaded = await read();
  assert.deepEqual(downloaded, file.bytes);
  await verifyBlindedPackage(p.receiptArtifact.bytes, [{ filename: file.filename, bytes: downloaded }]);
  await assert.rejects(verifyDeliveredResearchFile(record, { ...delivery, recipientId: "wrong" }, prepared.bytes, null, ""));
  await assert.rejects(verifyDeliveredResearchFile({ ...record, state: "pending" }, delivery, prepared.bytes, null, ""));
  return { record, read, downloaded, delivery };
}

it("verifies baseline before outcomes exist and keeps identically named packages separate", async () => {
  const a = await generate("unit,band,category\nU01,L,X\nU02,H,Y\nU03,L,Y\nU04,H,X");
  const first = await simulateDelivery(a, "A", "one");
  const saved = JSON.stringify([first.record, a.receipt]);
  const rows = (await adapter.parse(first.downloaded) as ResearchDataset).rows;
  assert.deepEqual(rows.map(row => row.slice(0, 2)), [["U01","L"],["U02","H"],["U03","L"],["U04","H"]]);
  assert.equal(rows[0][2], rows[3][2]);
  assert.notEqual(rows[0][2], rows[1][2]);
  assert.ok(rows.every(row => !["X","Y"].includes(String(row[2]))));
  const analysis = [{ filename: "analysis.R", bytes: encode("summary(x)") }];
  const lock = await createPackageAnalysisLock(a.receiptArtifact.bytes, analysis);
  const b = await generate("unit,score,arm\nU01,1,P\nU02,2,Q\nU03,3,P\nU04,4,Q");
  const second = await simulateDelivery(b, "B", "two");
  assert.equal(first.record.filename, second.record.filename);
  assert.notEqual(a.receipt.transformationId, b.receipt.transformationId);
  await assert.rejects(verifyBlindedPackage(a.receiptArtifact.bytes, b.files));
  await assert.rejects(openDatasetPackageMapping(b.receiptArtifact.bytes, a.secretArtifact.bytes));
  await assert.rejects(prepareResearchFile(first.record.filename, first.downloaded, "package_dataset",
    second.delivery.protection, second.delivery.packageDelivery));
  await assert.rejects(verifyLockedArtifacts(lock.receiptArtifact.bytes, analysis, await packageBlindingReference(b.receiptArtifact.bytes)));
  await verifyLockedArtifacts(lock.receiptArtifact.bytes, analysis, await packageBlindingReference(a.receiptArtifact.bytes));
  assert.deepEqual(await second.read(), second.downloaded);
  assert.deepEqual(await first.read(), first.downloaded);
  assert.equal(JSON.stringify([first.record, a.receipt]), saved);
});
