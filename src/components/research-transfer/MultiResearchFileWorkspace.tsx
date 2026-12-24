"use client";

import { stageTime } from "@/lib/blinding/stage-context";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { type AnalystKeyBackup, type PublicKeyJwk } from "@/lib/research-transfer/crypto";
import { MAX_BATCH_FILES, SUPPORTING_FILE_ACCEPT, prepareResearchFile, retrieveResearchFile, sendResearchFile,
  type FileProtection, type FilePurpose, type PackageDelivery, type ResearchFileRecord } from "@/lib/research-transfer/research-files";
import { MAX_TRANSFER_OBJECT_BYTES } from "@/lib/research-transfer/storage";
import { StudyEncryptionSetup } from "./StudyEncryptionSetup";

type Props = {
  studyId: string; userId: string; role: "custodian" | "analyst"; fileProtection: FileProtection;
  packageDelivery: PackageDelivery | null; canSend: boolean;
  packageLabel?: string;
  recipients: { userId: string; label?: string; publicJwk: PublicKeyJwk | null }[];
  backup: Pick<AnalystKeyBackup, "wrappedPrivateKey" | "salt" | "iv"> | null;
  transfers: ResearchFileRecord[];
};
type FileResult = { filename: string; status: "sent" | "already sent" | "skipped" | "failed"; detail?: string };
const control = "mt-2 block w-full rounded-lg border border-black/25 bg-background p-3 text-foreground dark:border-white/25";
const action = "rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50";
const panel = "rounded-2xl border border-black/15 p-5 dark:border-white/20";
function saveFile(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: "application/octet-stream" }));
  const link = document.createElement("a"); link.href = url; link.download = filename;
  const revoke = URL.revokeObjectURL.bind(URL);
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => revoke(url), 1000);
}
function messageOf(error: unknown) { return error instanceof Error ? error.message : "Unexpected research file error."; }

export function MultiResearchFileWorkspace({ studyId, userId, role, fileProtection, packageDelivery, packageLabel, canSend, recipients, backup, transfers }: Props) {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [recipientId, setRecipientId] = useState(packageDelivery && recipients.length > 1 ? "" : recipients[0]?.userId ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const selection = useRef(0);
  const [checks, setChecks] = useState<{ name: string; artifact?: string; digest?: string; error?: string }[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const [busy, setBusy] = useState(false);
  const activeDownloads = useRef(new Set<string>());
  const [downloading, setDownloading] = useState<string[]>([]);
  const [downloadFeedback, setDownloadFeedback] = useState<Record<string, {ok: boolean; text: string}>>({});
  const [results, setResults] = useState<FileResult[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const purpose: FilePurpose = packageDelivery ? "package_dataset" : "supporting";
  const recipient = recipients.find((item) => item.userId === recipientId);
  const strict = fileProtection === "recipient_e2ee_v1";
  const own = transfers.filter((item) => item.file_purpose === purpose && (role === "custodian" ? item.sender_id === userId : item.recipient_id === userId));
  const ready = own.filter((item) => item.state === "ready" && !item.abandoned_at);
  const selectedRecipientReady = ready.filter((item) => role === "analyst" || item.recipient_id === recipientId);

  const deliveryRows = packageDelivery?.datasets.map(dataset => {
    const matches = own.filter(item => !item.abandoned_at &&
      (role === "analyst" || item.recipient_id === recipientId) &&
      item.artifact_id === dataset.datasetId && item.filename === dataset.blinded.filename &&
      item.plaintext_sha256 === dataset.blinded.sha256 && item.plaintext_byte_length === dataset.blinded.byteLength);
    const status = matches.some(item => item.state === "ready") ? "Ready"
      : matches.some(item => item.state === "pending") ? "Pending" : "Not sent";
    return { dataset, status, pendingId: matches.find(item => item.state === "pending")?.id };
  }) ?? [];

  const pending = deliveryRows.some(row => row.status === "Pending");
  const allReady = deliveryRows.length > 0 && deliveryRows.every(row => row.status === "Ready");
  const rowFor = (id?: string) => deliveryRows.find(row => row.dataset.datasetId === id);
  const canSendSelection = !packageDelivery || (checks.length === files.length &&
    checks.some(check => rowFor(check.artifact)?.status === "Not sent"));

  async function inspectFiles(selected: File[]) {
    const token = ++selection.current;
    setFiles(selected); setChecks([]); setReviewed(false); setResults([]); setError(""); setNotice("");
    if (!packageDelivery || selected.length > MAX_BATCH_FILES) return;
    const matches: typeof checks = [];
    for (const file of selected) {
      if (selection.current !== token) return;
      try {
        if (!file.size || file.size > MAX_TRANSFER_OBJECT_BYTES) throw new Error("Empty or oversized file.");
        const verified = await prepareResearchFile(file.name, new Uint8Array(await file.arrayBuffer()), "package_dataset", fileProtection, packageDelivery);
        if (matches.some(match => match.artifact === verified.artifactId)) throw new Error("Duplicate registered dataset. Only one copy will be considered.");
        matches.push({ name: file.name, artifact: verified.artifactId ?? undefined, digest: verified.sha256 });
      } catch (error) { matches.push({ name: file.name, error: messageOf(error) }); }
    }
    if (selection.current === token) setChecks(matches);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || refreshing || !canSendSelection || !canSend || !recipient || (strict && !recipient.publicJwk) || !files.length || (!packageDelivery && !reviewed)) return;
    if (files.length > MAX_BATCH_FILES || new Set(files.map((file) => file.name)).size !== files.length) {
      setError("Select at most 20 files with distinct filenames per send."); return;
    }
    setBusy(true); setError(""); setNotice(""); setResults([]);
    const delivery = { studyId, recipientId, protection: fileProtection, packageDelivery };
    const completed: FileResult[] = [];
    const sentIdentities = new Set<string>();
    try {
      const supabase = createClient();
      for (const [index, file] of files.entries()) {
        try {
          if (packageDelivery && checks[index]?.error) {
            completed.push({filename:file.name, status:"skipped", detail:checks[index].error});
            setResults([...completed]);
            continue;
          }
          if (!file.size || file.size > MAX_TRANSFER_OBJECT_BYTES - (strict ? 16 : 0)) throw new Error("File is empty or exceeds the 4 MiB stored-object limit.");
          const prepared = await prepareResearchFile(file.name, new Uint8Array(await file.arrayBuffer()), purpose, fileProtection, packageDelivery);
          if (packageDelivery && (checks[index]?.artifact !== prepared.artifactId || checks[index]?.digest !== prepared.sha256)) {
            throw new Error("The selected copy did not pass the local check. Review the file before retrying.");
          }
          if (packageDelivery && rowFor(prepared.artifactId ?? undefined)?.status === "Pending") {
            completed.push({filename:file.name, status:"skipped", detail:"Pending attempt. Check delivery status before another send."});
            setResults([...completed]);
            continue;
          }
          const identity = JSON.stringify([prepared.artifactId, prepared.filename, prepared.sha256]);
          if (sentIdentities.has(identity) || selectedRecipientReady.some((item) => item.filename === prepared.filename && item.plaintext_sha256 === prepared.sha256 && item.artifact_id === prepared.artifactId)) {
            completed.push({ filename: file.name, status: "already sent" });
          } else {
            await sendResearchFile(supabase, delivery, prepared, recipient.publicJwk);
            sentIdentities.add(identity);
            completed.push({ filename: file.name, status: "sent" });
          }
        } catch (caught) { completed.push({ filename: file.name, status: "failed", detail: messageOf(caught) }); }
        setResults([...completed]);
      }
      const failed = completed.filter((item) => item.status === "failed");
      if (failed.length) {
        setNotice("Refresh and check pending sends before retrying only outstanding files. Successful files remain available.");
      } else if (completed.some(item => item.status === "skipped")) {
        setNotice("Review skipped files below. Only matching unsent files were sent.");
      } else setNotice("All selected files are available to the assigned analyst.");
      selection.current++; setChecks([]); setFiles([]); setReviewed(false);
      if (inputRef.current) inputRef.current.value = "";
    } catch (caught) { setError(messageOf(caught)); }
    finally { setBusy(false); router.refresh(); }
  }

  function attemptRecipient(record: ResearchFileRecord) {
    const name = recipients.find(r => r.userId === record.recipient_id)?.label;
    return [name, record.recipient_id].filter(Boolean).join(" · ");
  }

  async function abandon(record: ResearchFileRecord) {
    if (busy || refreshing) return;
    if (!window.confirm(`Abandon this pending send?\n${packageLabel ?? packageDelivery?.workflowId ?? "Supporting files"}\nRecipient · ${attemptRecipient(record)}\nAttempt · ${record.id}\nFile · ${record.filename}\n\nAny stored object will remain for audited operator cleanup. You can select the local file again for a new send.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await createClient().rpc("abandon_research_file", { p_transfer_id: record.id });
      if (result.error) throw new Error(result.error.message);
      setNotice("Pending send abandoned. Select the file again to retry.");
    } catch (caught) { setError(messageOf(caught)); }
    finally { setBusy(false); router.refresh(); }
  }

  async function download(record: ResearchFileRecord) {
    if (activeDownloads.current.has(record.id)) return;
    activeDownloads.current.add(record.id);
    setDownloading([...activeDownloads.current]);
    setDownloadFeedback(old => { const next = {...old}; delete next[record.id]; return next; });
    try {
      const bytes = await retrieveResearchFile(createClient(), record,
        { studyId, recipientId: userId, protection: fileProtection, packageDelivery }, backup, passphrase);
      saveFile(bytes, record.filename);
      setDownloadFeedback(old => ({...old, [record.id]: {ok:true, text:"Verified; download requested"}}));
    } catch (caught) {
      setDownloadFeedback(old => ({...old, [record.id]: {ok:false, text:messageOf(caught)}}));
    } finally {
      activeDownloads.current.delete(record.id);
      setDownloading([...activeDownloads.current]);
      router.refresh();
    }
  }

  return <div className="space-y-6">
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {role === "analyst" && strict && !backup && <section className={panel}><StudyEncryptionSetup studyId={studyId} userId={userId}/></section>}
    {role === "custodian" && <section className={panel}>
      <h2 className="text-xl font-semibold">{packageDelivery ? "Send blinded datasets" : "Send supporting research files"}</h2>
      <p className="mt-2 text-sm">{strict ? "Recipient-only encryption" : "Managed storage (not end-to-end encrypted)"}</p>
      <details className="mt-2 text-xs text-black/60 dark:text-white/60"><summary className="cursor-pointer">File requirements</summary><p className="mt-2">Up to 20 files per send; 4 MiB per stored object.{!packageDelivery && " Supporting files are shared as-is, not transformed or de-identified. Known secret JSON files are blocked locally; arbitrary content cannot be reliably screened."}</p></details>
      {!canSend ? <p className="mt-3 text-sm">New sends are unavailable for this Study or workflow state.</p> : !recipients.length ? <p className="mt-3 text-sm">Assign a blinded analyst before sending.</p> :
        <form id="delivery-controls" tabIndex={-1} onSubmit={send} className="mt-4 max-w-xl space-y-4">
          {packageDelivery && recipients.length === 1 && recipient && <p className="text-sm">Send to assigned analyst ({recipient.userId.slice(0, 8)}…)</p>}
          {recipients.length > 1 && <label className="block text-sm font-medium">Send to
            <select disabled={busy} value={recipientId} onChange={(event) => { setRecipientId(event.target.value); setResults([]); setNotice(""); setError("");
              if (packageDelivery) { selection.current++; setChecks([]); setFiles([]); if (inputRef.current) inputRef.current.value = ""; } }} className={control}>
              {packageDelivery && <option value="">Choose an analyst</option>}
              {recipients.map((item) => <option key={item.userId} value={item.userId}>{item.label ? item.label + " · " : ""}{item.userId.slice(0, 8)}…{item.userId.slice(-6)}{strict && !item.publicJwk ? " (encryption not ready)" : ""}</option>)}
            </select></label>}
          {packageDelivery && recipient && <p className="break-words text-sm">Confirm recipient · {recipient.label ?? "Verify the full analyst ID with the Study lead"} · {recipient.userId}</p>}
          {strict && (!packageDelivery || recipient) && !recipient?.publicJwk && <p className="text-sm">Waiting for analyst encryption setup.</p>}
          {packageDelivery && recipient && <div className="space-y-2 text-sm">
            {allReady && <p className="font-semibold">No files left to send to this analyst. Ready does not confirm download.</p>}
            {pending && <p>Check the existing attempt first. If still pending, ask the Study lead to verify storage before retrying or abandoning.</p>}
            <button type="button" className="block underline" disabled={busy || refreshing} onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Checking…" : "Check delivery status"}</button>
            <p>{deliveryRows.filter(row => row.status === "Ready").length} ready · {deliveryRows.filter(row => row.status === "Pending").length} pending · {deliveryRows.filter(row => row.status === "Not sent").length} unsent.
            {" "}<a className="underline" href="#registered-files">Review files before sending</a></p>
            {deliveryRows.map(({dataset,status,pendingId}) => <p className="break-words" key={dataset.datasetId}>
              {dataset.blinded.filename} · {dataset.blinded.byteLength} bytes · {dataset.blinded.sha256.slice(0,12)}… · {status}
              {pendingId && <a className="block underline" href={`#attempt-${pendingId}`}>Review pending attempt</a>}
            </p>)}
          </div>}
          <label htmlFor={inputId} className="sr-only">{packageDelivery ? "Choose registered blinded files" : "Choose supporting files"}</label>
          <input ref={inputRef} id={inputId} type="file" multiple accept={packageDelivery ? ".csv,.tsv,.xlsx" : SUPPORTING_FILE_ACCEPT} disabled={busy || (!!packageDelivery && !recipient)} className="block w-full min-w-0 text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-black/20 file:bg-transparent file:px-4 file:py-3 file:text-foreground hover:file:bg-black/5 dark:file:border-white/30 dark:hover:file:bg-white/10"
            onChange={(event) => void inspectFiles(Array.from(event.target.files ?? []))}/>
          {packageDelivery && files.length > 0 && <div aria-live="polite" className="space-y-2 [overflow-wrap:anywhere] break-words rounded-lg border p-3 text-sm">
            <strong>{packageLabel ?? packageDelivery.workflowId}</strong>
            <p>To · {recipient?.label} {recipient?.userId}</p>
            {files.length > MAX_BATCH_FILES ? <p>Select at most 20 files.</p> : checks.length !== files.length ? <p>Checking local files…</p> :
              checks.map((check,index) => <div key={index}>
                <p>{check.name}</p>
                {check.error ? <p role="alert">Will not send · {check.error}</p> :
                  <p>Exact match · {rowFor(check.artifact)?.dataset.blinded.filename} · {check.digest?.slice(0,12)}… · {rowFor(check.artifact)?.status === "Not sent" ? "Will send" : "Skipped · " + rowFor(check.artifact)?.status}</p>}
              </div>)}
          </div>}
          {!packageDelivery && files.length > 0 && <p className="break-all text-sm">{files.map((file) => file.name).join(", ")}</p>}
          {!packageDelivery && <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={busy} checked={reviewed} onChange={(event) => setReviewed(event.target.checked)}/>
            <span>I checked that these files and filenames do not reveal assignments or secrets.</span></label>}
          {packageDelivery && files.length > 0 && checks.length === files.length && <p className="font-semibold text-sm" aria-live="polite">
            Eligible to send · {checks.filter(check => rowFor(check.artifact)?.status === "Not sent").length} of {files.length} selected
          </p>}
          <button type="submit" disabled={busy || refreshing || !canSendSelection || !recipient || strict && !recipient.publicJwk || !files.length || files.length > MAX_BATCH_FILES || !packageDelivery && !reviewed} className={action}>{busy ? "Working…" : "Send files securely"}</button>
        </form>}
      {results.length > 0 && <ul aria-label="Send results" className="mt-4 space-y-2 text-sm">{results.map((item) => <li key={item.filename} className="break-words"><strong>{item.filename}</strong> — {item.status}{item.detail ? `: ${item.detail}` : ""}</li>)}</ul>}
    </section>}
    {packageDelivery && <section id="registered-files" tabIndex={-1} className={panel}>
      <h2 className="font-semibold">Registered package files</h2>
      {role === "custodian" && <div className="mt-2 text-sm">If no exact copy remains, stop and contact the Study lead.<details><summary className="cursor-pointer underline">How to resume a delivery</summary>Check sent and pending files for this recipient. Look in Downloads or your secure backup. Send only outstanding files. Registration saved the receipt alone. A secret or a newly generated package cannot replace a missing file.</details></div>}
      {role === "custodian" && !recipient ? <p className="mt-2 text-sm">Select a recipient to see delivery status.</p> : <p className="mt-2 text-sm">{deliveryRows.filter(row => row.status === "Ready").length} of {deliveryRows.length} files ready{role === "custodian" ? " for selected recipient" : " for you"}.</p>}
      {role === "custodian" && deliveryRows.some(row => row.status === "Pending") && <p className="mt-2 text-sm font-medium">Refresh before retrying. If still pending, confirm whether storage received the file with the Study lead before abandoning the send.</p>}
      <ul className="mt-3 space-y-2 text-sm">{deliveryRows.map(({dataset,status}) => <li key={dataset.datasetId} className="break-all">{dataset.blinded.filename} ({dataset.blinded.byteLength.toLocaleString()} bytes) · SHA-256 {dataset.blinded.sha256.slice(0, 12)}…{role === "custodian" && recipient && <strong> · {status}</strong>}<details><summary className="cursor-pointer underline">Full SHA-256</summary>{dataset.blinded.sha256}</details></li>)}</ul>
      {role === "custodian" && canSend && recipients.length > 0 && <a className="text-sm underline" href="#delivery-controls">Return to delivery controls</a>}
    </section>}
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-lg font-semibold">{role === "custodian" ? "Sent files and pending sends" : "Files shared with you"}</h2>{role === "analyst" && ready.length > 0 && <details className="text-xs text-black/60 dark:text-white/60"><summary className="cursor-pointer">Download help</summary><p className="mt-1 max-w-xs">Allow site downloads if blocked. {strict && "Reload clears the passphrase. "}Check Downloads to confirm saving.</p></details>}</div>
      {role === "analyst" && ready.some((item) => item.transfer_mode === "recipient_e2ee_v1") && backup && <label className="mt-3 block max-w-lg text-sm font-medium">Recovery passphrase
        <input type="password" value={passphrase} autoComplete="current-password" disabled={downloading.length > 0} onChange={(event) => setPassphrase(event.target.value)} className={control}/>
        </label>}
      {role === "analyst" && strict && backup && ready.length > 0 && passphrase && <button type="button" disabled={downloading.length > 0} className="mt-2 text-sm underline disabled:opacity-50" onClick={() => setPassphrase("")}>Clear passphrase</button>}
      {packageDelivery && role === "custodian" && <p className="text-sm">Your attempts for all analysts in this package.</p>}
      {!own.length ? <p className="mt-2 text-sm">{packageDelivery && role === "custodian" ? "No recorded attempts by you." : "No files yet."}</p> : <ul className="mt-3 divide-y divide-black/10 dark:divide-white/15">{own.map((item) => <li key={item.id} id={`attempt-${item.id}`} tabIndex={-1} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1 text-sm"><p className="break-all font-medium">{item.filename}</p>
          <p className="break-all text-xs text-black/60 dark:text-white/60">{item.abandoned_at ? "Abandoned — operator cleanup" : item.state} · {item.plaintext_byte_length.toLocaleString()} bytes · Started {stageTime(item.created_at)}{role === "custodian" ? ` · recipient ${recipients.find(r => r.userId === item.recipient_id)?.label ?? ""} ${item.recipient_id.slice(0, 8)}…${item.recipient_id.slice(-6)}` : ""}</p>
          {packageDelivery && <details className="break-all text-xs"><summary className="cursor-pointer underline">Attempt details</summary>
            <p>Transfer · {item.id}</p><p>Recipient · {item.recipient_id}</p><p>SHA-256 · {item.plaintext_sha256}</p>
            {item.ready_at && <p>Ready · {stageTime(item.ready_at)}</p>}
          </details>}</div>
        {role === "analyst" && item.state === "ready" && !item.abandoned_at && <div className="flex max-w-full flex-col items-end gap-1"><button type="button" aria-busy={downloading.includes(item.id)} disabled={downloading.includes(item.id) || item.transfer_mode === "recipient_e2ee_v1" && (!backup || !passphrase)} onClick={() => download(item)} className={action}>{downloading.includes(item.id) ? "Downloading…" : "Download file"}</button>
          {downloadFeedback[item.id] && <p role={downloadFeedback[item.id].ok ? "status" : "alert"} className={`break-words text-xs ${downloadFeedback[item.id].ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{downloadFeedback[item.id].text}</p>}</div>}
        {role === "custodian" && item.state === "pending" && !item.abandoned_at && <div className="w-full space-y-2 text-sm">
          <div className="[overflow-wrap:anywhere]">
            <strong>{packageLabel ?? packageDelivery?.workflowId ?? "Supporting files"}</strong>
            <p className="font-medium">Recipient · {attemptRecipient(item)}</p>
            <p>Pending attempt · {item.id}</p>
          </div>
          <button type="button" disabled={busy || refreshing} className={action} onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Checking…" : "Refresh this attempt"}</button>
          <p>Confirm storage status with the Study lead first. Abandonment ends this attempt and leaves any stored object for audited cleanup. A new send needs the exact saved copy.</p>
          <button type="button" disabled={busy || refreshing} onClick={() => abandon(item)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">Abandon pending send</button></div>}
      </li>)}</ul>}
    </section>
  </div>;
}
