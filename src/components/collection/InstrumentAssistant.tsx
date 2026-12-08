"use client";
import { useRef, useState } from "react";
import { parseDefinition, type Definition } from "@/lib/collection/model";
export function InstrumentAssistant({ studyId, draft, onAccept, field, secondary }: { studyId: string; draft: Definition; onAccept: (d: Definition) => void; field: string; secondary: string }) {
  const [prompt, setPrompt] = useState("");
  const [includeDraft, setIncludeDraft] = useState(false);
  const [approved, setApproved] = useState("");
  const material = JSON.stringify({ prompt, draft: includeDraft ? draft : null });
  const consent = approved === material;
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [proposal, setProposal] = useState<{ definition: Definition; baseline: string } | null>(null);
  const [error, setError] = useState("");
  async function generate() {
    if (locked.current || !consent || !prompt.trim()) return;
    locked.current = true; setBusy(true); setProposal(null); setError(""); setApproved("");
    const baseline = JSON.stringify(draft);
    try {
      const r = await fetch(`/api/studies/${encodeURIComponent(studyId)}/collection/ai`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, draft: includeDraft ? draft : null, consent: true }) });
      const body = await r.json();
      if (!r.ok) { setError(typeof body.error === "string" ? body.error : "Instrument assistance unavailable."); return; }
      setProposal({ definition: parseDefinition(body.definition), baseline });
    } catch { setError("Instrument assistance unavailable. Your draft has not changed."); }
    finally { locked.current = false; setBusy(false); }
  }
  const stale = proposal !== null && proposal.baseline !== JSON.stringify(draft);
  return <details className="rounded-lg border border-black/10 p-3 dark:border-white/15">
    <summary className="cursor-pointer text-sm font-medium">AI instrument assistance (Pro)</summary>
    <div className="mt-3 grid gap-3 text-sm">
      <p>Optional suggestions from OpenAI. Use synthetic instructions only. Do not include participant information, confidential material, allocations or credentials. Suggestions are not validated measurements.</p>
      <label className="grid gap-1">Instrument instruction<textarea className={field} maxLength={2000} rows={3} value={prompt} disabled={busy} onChange={e => { setPrompt(e.target.value); setApproved(""); }}/></label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={includeDraft} disabled={busy} onChange={e => { setIncludeDraft(e.target.checked); setApproved(""); }}/>Include current instrument definition for revision (no collected responses are retrieved).</label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={consent} disabled={busy} onChange={e => setApproved(e.target.checked ? material : "")}/>I confirm these materials are synthetic and agree to send the instruction{includeDraft ? " and current instrument definition" : ""} to OpenAI.</label>
      <div><button type="button" className={secondary} disabled={busy || !consent || !prompt.trim()} onClick={() => void generate()}>{busy ? "Generating suggestion…" : "Generate suggestion"}</button></div>
      {error && <p role="alert">{error}</p>}
      {proposal && <div className="grid gap-2 rounded-lg border border-black/10 p-3 dark:border-white/15">
        <h3 className="font-medium">Review suggestion: {proposal.definition.title}</h3>
        <ol className="list-decimal space-y-2 pl-5">{proposal.definition.items.map(i => <li key={i.id}><span className="break-words">{i.label} ({i.id}, {i.type})</span>{i.options && <ul className="list-disc pl-5">{i.options.map(o => <li key={o.id}>{o.label} ({o.id}: {o.code})</li>)}</ul>}</li>)}</ol>
        <p>Accepting replaces the current unsaved editor contents. It does not save or publish. Review identifiers, wording, measurement properties and option codes before publication.</p>
        {stale && <p role="status">The editor changed after this request. Discard the suggestion and generate again if needed.</p>}
        <div className="flex flex-wrap gap-2"><button className={secondary} type="button" disabled={stale} onClick={() => { onAccept(proposal.definition); setProposal(null); }}>Use suggestion in editor</button><button className={secondary} type="button" onClick={() => setProposal(null)}>Discard suggestion</button></div>
      </div>}
    </div>
  </details>;
}
