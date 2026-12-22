"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { adapterForFilename } from "@/lib/datasets/formats";
import { type ResearchDataset } from "@/lib/datasets/types";
import { createDatasetPackage, type DatasetInput } from "@/lib/blinding/package-v05/package";
import { suggestPackageFilenames, validatePackageFilename } from "@/lib/blinding/package-v05/filenames";
import { inspectMappingGroup, type MappingGroupInput } from "@/lib/blinding/package-v05/mappings";
import { createResearchAnalysisLock, supportedBlindingReference } from "@/lib/blinding/package-v05/legacy-lock";
import { verifyLockedArtifacts } from "@/lib/blinding/package-v05/analysis-lock";
import { verifyBlindedPackage } from "@/lib/blinding/package-v05/receipt";
import { sha256Hex } from "@/lib/blinding/hashing";

type Loaded = DatasetInput & { filename: string; dataset: ResearchDataset };
type Generated = Awaited<ReturnType<typeof createDatasetPackage>>;
const buttonClass = "rounded-xl border border-black/20 px-4 py-2.5 text-sm font-medium hover:bg-black/5 disabled:opacity-40 dark:border-white/25 dark:hover:bg-white/10";
const primaryClass = "rounded-xl bg-foreground px-4 py-2.5 text-sm font-semibold text-background disabled:opacity-40";
const sectionClass = "space-y-5 rounded-2xl border border-black/10 p-6 dark:border-white/15";
const message = (e: unknown) => e instanceof Error ? e.message : "Operation failed.";
const read = async (file: File) => new Uint8Array(await file.arrayBuffer());
const readFiles = (files: File[]) => Promise.all(files.map(async (file) => ({ filename: file.name, bytes: await read(file) })));
function download(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes).buffer], { type: "application/octet-stream" }));
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  // Keep the object URL alive until the browser has begun the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function FilePicker({ label, onChange, accept, multiple = false, disabled }: { label: string; onChange: (files: File[]) => void; accept?: string; multiple?: boolean; disabled: boolean }) {
  return <label className="block text-sm font-medium">{label}<input className="mt-2 block w-full min-w-0 text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-black/20 file:bg-transparent file:px-4 file:py-3 file:text-foreground hover:file:bg-black/5 dark:file:border-white/30 dark:hover:file:bg-white/10" type="file" accept={accept} multiple={multiple} disabled={disabled} onChange={(e) => onChange(Array.from(e.currentTarget.files ?? []))}/></label>;
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className={sectionClass}><h2 className="text-lg font-semibold">{title}</h2>{children}</section>;
}
type Registration = { studyId: string; workflowId: string; deliveryAvailable?: boolean; registerAction: (formData: FormData) => Promise<{ok: true; transformationRecordId: string} | {ok: false; error: string}> };
function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
export function ResearchPackageWorkspace({ registration }: { registration?: Registration } = {}) {
  const router = useRouter();
  const [destination,setDestination] = useState("");
  const [copyError, setCopyError] = useState<string | null>(null);
  const [verified, setVerified] = useState<Generated | null>(null);
  const [custody, setCustody] = useState(false);
  const [stage, setStage] = useState<"blind" | "lock" | "verify">("blind");
  const [sources, setSources] = useState<Loaded[]>([]);
  // Empty means unselected; unique default group per variable. Reusing an
  // existing group is an explicit action; names never determine membership.
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [outputNames, setOutputNames] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Generated | null>(null);
  const [ack, setAck] = useState(false);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [lock, setLock] = useState<File | null>(null);
  const [lockResult, setLockResult] = useState<Awaited<ReturnType<typeof createResearchAnalysisLock>> | null>(null);
  const [verification, setVerification] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { groups, groupErrors, groupWarnings } = useMemo(() => {
    const groups = new Map<string, MappingGroupInput>();
    for (const source of sources) for (const variable of source.dataset.variables) {
      const id = `${source.datasetId}:${variable.id}`;
      const group = assignments[id];
      if (!group) continue;
      const existing = groups.get(group) ?? { members: [] };
      existing.members.push({ datasetId: source.datasetId, variableId: variable.id });
      groups.set(group, existing);
    }
    const groupErrors = new Map<string, string>();
    const groupWarnings = new Set<string>();
    const datasets = new Map(sources.map(s => [s.datasetId, s.dataset]));
    for (const [id, group] of groups) {
      try { if (inspectMappingGroup(datasets, group).disjoint) groupWarnings.add(id); }
      catch (e) { groupErrors.set(id, message(e)); }
    }
    return { groups, groupErrors, groupWarnings };
  }, [sources, assignments]);
  const hasSelection = groups.size > 0;
  const isUnchanged = (source: Loaded) => !source.dataset.variables.some(v => Boolean(assignments[`${source.datasetId}:${v.id}`]));
  const suggestedNames = suggestPackageFilenames(sources.map(s => ({filename:s.filename, extension:s.adapter.extension, unchanged:isUnchanged(s)})));
  const names = sources.map((s,i) => outputNames[s.datasetId] ?? suggestedNames[i]);
  const nameErrors = names.map((name,i) => {
    try { validatePackageFilename(name,sources[i].adapter.extension); }
    catch (e) { return message(e); }
    return names.filter(other => other.toLowerCase() === name.toLowerCase()).length > 1 ? "Output filenames must be unique." : null;
  });
  const linked = [...groups.values()].some(g => g.members.length > 1);
  const groupOptions = [...groups].map(([id, group]) => {
    const member = group.members[0];
    const source = sources.find(s => s.datasetId === member.datasetId)!;
    const variable = source.dataset.variables.find(v => v.id === member.variableId)!;
    return { id, label: `${source.datasetId} · ${source.filename}: ${variable.name}`, count: group.members.length, name: variable.name };
  });
  function assign(id: string, group: string, separate = false) {
    resetOutput();
    setAssignments(old => {
      const next = { ...old };
      // If the anchor leaves, move remaining members to a real member's ID.
      if (old[id] === id && (group !== id || separate)) {
        const rest = Object.keys(old).filter(k => k !== id && old[k] === id);
        for (const k of rest) next[k] = rest[0];
      }
      next[id] = group;
      return next;
    });
  }
  function resetOutput() { setCopyError(null); setVerified(null); setCustody(false); setResult(null); setAck(false); setLockResult(null); setVerification(null); setError(null); }
  async function run(operation: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await operation(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  function load(files: File[]) {
    setSources([]); setAssignments({}); setOutputNames({}); resetOutput();
    void run(async () => {
      if (files.length > 20 || files.reduce((sum, f) => sum + f.size, 0) > 64 * 1024 * 1024) throw new Error("Select at most 20 datasets totaling 64 MiB in this local workspace.");
      const loaded: Loaded[] = [];
      for (const [i, file] of files.entries()) {
        try {
          const adapter = adapterForFilename(file.name), bytes = await read(file);
          loaded.push({ datasetId: `d${i + 1}`, filename: file.name, adapter, bytes, dataset: await adapter.parse(bytes) });
        } catch (e) { throw new Error(`${file.name}: ${message(e)}`); }
      }
      setSources(loaded);
    });
  }
  return <div className="space-y-5">
    {!registration && <div className="flex flex-wrap gap-2" aria-label="Local research package operation">
      {([['blind','Create package'],['lock','Lock analysis'],['verify','Verify files']] as const).map(([value,label]) => <button key={value} type="button" disabled={busy} aria-pressed={stage === value} className={`${buttonClass} ${stage === value ? "bg-slate-950 text-white" : ""}`} onClick={() => { setStage(value); setSources([]); setAssignments({}); setOutputNames({}); setReceipt(null); setFiles([]); setLock(null); resetOutput(); }}>{label}</button>)}
    </div>}
    {stage === "blind" ? <Panel title="Select and blind datasets">
      <fieldset className="min-w-0 space-y-5" disabled={busy || !!(registration && result)}>
      <FilePicker label="Research datasets (CSV, TSV, XLSX)" accept=".csv,.tsv,.xlsx" multiple disabled={busy} onChange={load}/>
      {sources.length > 0 && <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Variables to blind</h3><details className="max-w-sm text-sm"><summary className="cursor-pointer underline underline-offset-4">Mapping help</summary><p className="mt-2">Link variables to share a mapping. Datasets with no selections keep their values, but are regenerated.</p></details></div>}
      {sources.map((source,i) => <fieldset key={source.datasetId} disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
        <legend className="max-w-full break-all px-1 font-medium">{source.filename}</legend>
        <p className="text-xs text-black/60 dark:text-white/60">{source.dataset.rows.length} observations · {source.dataset.variables.length} variables</p>
        {source.dataset.variables.map((v) => {
          const id = `${source.datasetId}:${v.id}`;
          const selected = assignments[id];
          const group = selected ? groups.get(selected) : undefined;
          const problem = selected ? groupErrors.get(selected) : undefined;
          return <div className="min-w-0 space-y-1" key={id}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-w-0 items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(selected)} onChange={e => assign(id, e.currentTarget.checked ? id : "")}/><span className="break-all">{v.name}</span></label>
              {selected && <select aria-label={`Mapping group for ${source.datasetId} · ${source.filename}: ${v.name}`} aria-invalid={Boolean(problem)} className="min-w-0 max-w-full rounded-lg border border-black/20 bg-background p-2 text-sm dark:border-white/25" value={group?.members.length === 1 ? "independent" : selected} onChange={e => assign(id, e.currentTarget.value === "independent" ? id : e.currentTarget.value, e.currentTarget.value === "independent")}>
                <option value="independent">Independent mapping</option>
                {groupOptions.filter(o => o.id !== selected || o.count > 1).sort((a,b) => Number(b.name === v.name) - Number(a.name === v.name)).map(o => <option key={o.id} value={o.id}>{o.id === selected ? "Linked: " : "Link to "}{o.label}</option>)}
              </select>}
            </div>
            {selected && !problem && groupWarnings.has(selected) && <p className="text-xs text-amber-800 dark:text-amber-300">Some linked variables share no observed codes. Check that this is intentional.</p>}
            {problem && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{problem}</p>}
          </div>;
        })}
        <label className="block text-sm">Output filename
          <input type="text" value={names[i]} aria-invalid={Boolean(nameErrors[i])} onChange={e => { resetOutput(); setOutputNames(old => ({...old,[source.datasetId]:e.target.value})); }} className="mt-1 block w-full max-w-lg rounded-lg border border-black/20 bg-background p-2 text-sm dark:border-white/25"/>
        </label>
        {nameErrors[i] && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{nameErrors[i]}</p>}
      </fieldset>)}
      {sources.length > 0 && !hasSelection && <p className="text-xs text-black/60 dark:text-white/60">Select at least one variable to blind.</p>}
      {groups.size > 0 && <label className="flex gap-2 text-sm"><input type="checkbox" disabled={busy} checked={ack} onChange={(e) => setAck(e.currentTarget.checked)}/><span>{linked ? "Linked codes have the same meaning, and the output and filenames are safe to share." : "The output is safe to share with the blinded analyst, including its filenames."}</span></label>}
      <button type="button" className={primaryClass} disabled={busy || !hasSelection || !ack || groupErrors.size > 0 || nameErrors.some(Boolean)} onClick={() => { setResult(null); setCustody(false); void run(async () => { const generated = await createDatasetPackage(sources.map((s,i) => ({ ...s, outputFilename:names[i], includeWithoutBlinding: isUnchanged(s) })), [...groups.values()]); if (registration && generated.receiptArtifact.bytes.byteLength > 524288) throw new Error("Registered package receipt exceeds 512 KiB. Select fewer variables or categories."); setResult(generated); }); }}>Generate package</button>
      </fieldset>
      {result && <div className="min-w-0 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
        <p role="status" className="font-semibold">Package generated</p>
        {registration && <p className="text-sm">Download each dataset and the public receipt now. Save the private secret separately. Leaving this page clears the generated copies. Registration stores only the receipt and sends nothing to the analyst.</p>}
        <div className="flex flex-wrap gap-2">{result.files.map(f => <button key={f.datasetId} type="button" className={`${buttonClass} max-w-full break-all`} onClick={() => download(f.bytes, f.filename)}>{f.filename}</button>)}
        <button type="button" className={buttonClass} onClick={() => download(result.receiptArtifact.bytes, "blinding-package-receipt.json")}>Public receipt</button></div>
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"><button type="button" className="rounded-lg bg-amber-950 px-4 py-2.5 text-sm font-semibold text-white dark:bg-amber-100 dark:text-amber-950" onClick={() => download(result.secretArtifact.bytes, "unblinding-secret.json")}>Custodian secret — private</button><p className="text-xs">Keep separate. Do not share before authorization.</p></div>
        <details className="text-xs"><summary className="cursor-pointer">Technical details</summary><p className="mt-2 break-all">Manifest SHA-256: {result.receipt.manifestSha256}</p></details>
        {registration && <div className="space-y-2">
          {destination ? <p role="status" className="text-sm">Receipt registered. <a className="underline" href={destination}>{registration.deliveryAvailable ? "Continue to delivery" : "Return to workflow"}</a></p> : <>
          <p className="text-sm">Check your saved copies before leaving. Select {result.files.length===1?"your saved dataset":`all ${result.files.length} dataset files together`}, without the receipt or secret. This check runs on this device. You can download any missing file again above.</p>
          <FilePicker key={result.receipt.manifestSha256} label="Check saved datasets" multiple disabled={busy} accept=".csv,.tsv,.xlsx" onChange={selected => {
            setCopyError(null);
            setVerified(null);
            setCustody(false);
            void run(async () => {
              if (selected.length !== result.files.length ||
                  selected.reduce((n,f)=>n+f.size,0) !== result.files.reduce((n,f)=>n+f.bytes.length,0))
                return setCopyError("Select the complete set of saved datasets with their original sizes. Download any missing or changed file again above.");
              try {
                await verifyBlindedPackage(result.receiptArtifact.bytes, await readFiles(selected));
              } catch {
                setCopyError("File integrity check failed. Select the original files with matching names, sizes and contents. You can download them again above.");
                return;
              }
              setVerified(result);
            });
          }}/>
          {copyError && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{copyError}</p>}
          {verified === result && <p role="status" className="text-sm font-medium">All saved datasets match this receipt. {registration.deliveryAvailable ? "After registration, select these same files for delivery." : "Keep these files for later verification."}</p>}
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={custody} disabled={busy || verified !== result} onChange={(e) => setCustody(e.currentTarget.checked)}/>I saved all blinded files and the public receipt, and kept the secret separate.</label>
          <button type="button" className={primaryClass} disabled={!custody || busy || verified !== result} onClick={() => void run(async () => {
            const data = new FormData(); data.set("studyId", registration.studyId); data.set("workflowId", registration.workflowId);
            data.set("publicReceiptBase64", bytesToBase64(result.receiptArtifact.bytes)); data.set("acknowledgeCustody", "on");
            const registered = await registration.registerAction(data);
            if (!registered.ok) throw new Error(registered.error);
            const next = `/studies/${registration.studyId}/blinding/${registration.workflowId}${registration.deliveryAvailable ? "/transfer" : "?view=blinding"}`;
            setDestination(next);
            router.replace(next);
          })}>Register blinded package</button>
          <button type="button" disabled={busy} className={buttonClass} onClick={() => {
            if (window.confirm("Discard the generated package and return to setup? Generating again creates a different package.")) resetOutput();
          }}>Discard local package and edit setup</button>
          </>}
        </div>}
      </div>}
    </Panel> : <Panel title={stage === "lock" ? "Lock analysis artifacts locally" : "Verify exact file set"}>
      <FilePicker key={`${stage}-receipt`} label="Public blinding receipt" accept=".json" disabled={busy} onChange={(f) => { resetOutput(); setReceipt(f[0] ?? null); }}/>
      {stage === "verify" && <FilePicker label="Analysis lock receipt (optional; omit to verify blinded package)" accept=".json" disabled={busy} onChange={(f) => { resetOutput(); setLock(f[0] ?? null); }}/>}
      <FilePicker key={`${stage}-files`} label={stage === "lock" || lock ? "Analysis artifacts" : "Blinded datasets"} multiple disabled={busy} onChange={(f) => { resetOutput(); setFiles(f); }}/>
      <details className="text-xs"><summary className="cursor-pointer">Privacy</summary><p>File bytes stay in this browser. Receipts include filenames, sizes and hashes.</p></details>
      <button type="button" className={buttonClass} disabled={busy || !receipt || !files.length} onClick={() => {
        if (!receipt) return;
        resetOutput();
        void run(async () => {
          const bytes = await read(receipt), selected = await readFiles(files);
          if (stage === "lock") setLockResult(await createResearchAnalysisLock(bytes, selected));
          else {
            if (lock) await verifyLockedArtifacts(await read(lock), selected, await supportedBlindingReference(bytes));
            else await verifyBlindedPackage(bytes, selected);
            setVerification(`Exact file set matches the supplied receipt. Public receipt SHA-256: ${await sha256Hex(bytes)}. This does not establish registered Study provenance.`);
          }
        });
      }}>{stage === "lock" ? "Create analysis lock" : "Verify files"}</button>
      {lockResult && <div className="space-y-2"><p className="text-sm">{lockResult.receipt.analysisArtifacts.length} artifacts committed to one local lock.</p><button type="button" className={buttonClass} onClick={() => download(lockResult.receiptArtifact.bytes, "analysis-lock-receipt.json")}>Download lock receipt</button></div>}
      {verification && <p role="status" className="break-all text-sm">{verification}</p>}
    </Panel>}
    {busy && <p role="status" className="text-sm">Processing local files…</p>}
    {error && <p role="alert" className="break-all rounded-lg border border-red-300 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
  </div>;
}


/** Verify local files against the exact registered public receipt. */
export function RegisteredPackageVerification({ receiptBase64, receiptSha256, lock }: { receiptBase64: string; receiptSha256: string; lock?: { receiptBase64: string; receiptSha256: string } }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bytes = () => Uint8Array.from(atob(receiptBase64), (c) => c.charCodeAt(0));
  const lockBytes = () => Uint8Array.from(atob(lock?.receiptBase64 ?? ""), (c) => c.charCodeAt(0));
  return <div className="mt-5 space-y-3">
    <button type="button" className={buttonClass} onClick={() => lock ? download(lockBytes(), "analysis-lock-receipt.json") : download(bytes(), "blinding-package-receipt.json")}>{lock ? "Download registered lock receipt" : "Download registered public receipt"}</button>
    <FilePicker label={lock ? "Verify locked analysis files" : "Verify blinded dataset files"} multiple disabled={busy} onChange={(selected) => { setFiles(selected); setStatus(null); setError(null); }}/>
    <button type="button" className={buttonClass} disabled={busy || !files.length} onClick={async () => {
      setBusy(true); setStatus(null); setError(null);
      try {
        const receipt = bytes();
        if (await sha256Hex(receipt) !== receiptSha256) throw new Error("Registered receipt hash mismatch.");
        if (lock) {
          const lockArtifact = lockBytes();
          if (await sha256Hex(lockArtifact) !== lock.receiptSha256) throw new Error("Registered lock receipt hash mismatch.");
          await verifyLockedArtifacts(lockArtifact, await readFiles(files), await supportedBlindingReference(receipt));
          setStatus("All analysis files match the registered lock.");
        } else {
          await verifyBlindedPackage(receipt, await readFiles(files));
          setStatus("All blinded files match the registered package.");
        }
      } catch (e) { setError(message(e)); } finally { setBusy(false); }
    }}>Verify exact file set</button>
    {status && <p role="status">{status}</p>}{error && <p role="alert">{error}</p>}
  </div>;
}
