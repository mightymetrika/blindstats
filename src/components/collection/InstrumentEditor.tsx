"use client";
import { useId, useState } from "react";
import { ITEM_TYPES, blankDefinition, isChoice, parseDefinition, validateDraft, type Definition, type Item, type ItemType, type Option } from "@/lib/collection/model";
import type { CollectionProtocolDefaults, CollectionProtocolSource } from "@/lib/collection/protocol-defaults";
import { ProtocolRecommendations } from "./ProtocolRecommendations";
import { InstrumentAssistant } from "./InstrumentAssistant";
import { ResponseFields } from "./ResponseFields";
import type { Answers } from "@/lib/collection/model";

export const field = "w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20";
export const button = "rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50";
export const secondary = "rounded-lg border border-black/15 px-3 py-2 text-sm dark:border-white/20 disabled:opacity-50";
export const panel = "rounded-2xl border border-black/10 p-5 dark:border-white/15";
const defaultOptions: Option[] = [{ id: "option_1", label: "", code: 1 }, { id: "option_2", label: "", code: 2 }];
export function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
export function InstrumentEditor({ wordingChoices, initial, version, newerPublished = false, disabled, onPublish, onSave, onCancel, aiStudyId, titleRecommendations }: { wordingChoices?: CollectionProtocolDefaults | null; initial?: Definition; version: number; newerPublished?: boolean; disabled: boolean; onPublish: (def: Definition) => Promise<boolean>; onSave: (def: Definition) => Promise<boolean>; onCancel: () => void; aiStudyId?: string; titleRecommendations?: { values?: readonly string[]; source?: CollectionProtocolSource } }) {
  const [draft, setDraft] = useState<Definition>(() => initial ? structuredClone(initial) : blankDefinition());
  const [savedDefinition, setSavedDefinition] = useState(() => JSON.stringify(draft));
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== savedDefinition;
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<Definition | null>(null);
  const [previewAnswers, setPreviewAnswers] = useState<Answers>({});
  const [confirmed, setConfirmed] = useState(false);
  const editorId = useId();
  const [missing, setMissing] = useState<number | null>(null);
  // Keep hints outside the instrument. Object identity survives row removal,
  // unlike array indexes or editable (possibly duplicate) identifiers.
  const [hints, setHints] = useState(new Map<Item,string>());
  function update(next: Definition, copy?: {item:Item; hint:string}) {
    const retained = new Map<Item,string>();
    for (const item of next.items) {
      const hint = hints.get(item);
      if (hint) retained.set(item,hint);
    }
    if (copy) retained.set(copy.item,copy.hint);
    setHints(retained);
    setMissing(null);
    setDraft(next); setConfirmed(false); setPreview(null); setMessage("");
  }
  function patch(i: number, item: Item, hint = hints.get(draft.items[i])) {
    update({ ...draft, items: draft.items.map((x, j) => i === j ? item : x) },
      hint && item.label.trim() ? {item,hint} : undefined);
  }
  function previewDraft() {
    const first = draft.items.findIndex(item=>!item.label.trim());
    if (first >= 0) {
      let canSave = true;
      try { validateDraft(draft); } catch { canSave = false; }
      setMissing(first);
      setMessage(`Item ${first+1} needs wording to preview.${canSave && !newerPublished ? " Blank wording is allowed when saving a draft." : ""}`);
      document.getElementById(editorId+"-wording-"+first)?.focus();
      return;
    }
    const definition = checked();
    if (definition) { setPreviewAnswers({}); setPreview(definition); }
  }
  function option(i: number, j: number, next: Option) { const item = draft.items[i]; patch(i, { ...item, options: item.options!.map((o, k) => j === k ? next : o) }); }
  function changeType(i: number, type: ItemType) { const { id, label, options } = draft.items[i]; patch(i, { id, label, type, ...(isChoice(type) ? { options: options ?? structuredClone(defaultOptions) } : {}) }); }
  function checked() { setMissing(null); try { setMessage(""); return parseDefinition(draft); } catch (e) { setMessage((e as Error).message); return null; } }
  async function importFile(file?: File) {
    if (!file) return;
    setMissing(null);
    try { if (file.size > 100000) throw new Error("Instrument file is too large."); update(parseDefinition(JSON.parse(await file.text()))); } catch (e) { setMessage((e as Error).message); }
  }
  return <section className={panel}>
    <h2 className="text-lg font-semibold">{newerPublished ? `Working copy of published v${version}` : version ? `Revision draft for version ${version + 1}` : "New instrument draft"}</h2>
    <p className="mt-1 text-sm text-black/60 dark:text-white/60">{newerPublished ? "A newer version exists. To save or publish changes, start from the latest published version." : <>{version > 0 && `Source: published v${version}. Saving requires the latest published version. `}Save a draft to resume editing later. Blank wording is allowed in saved drafts; identifiers and codes must be valid.</>} Published definitions cannot be edited in place.</p>
    <fieldset disabled={disabled || saving} className="mt-4 grid gap-4">
      <div className="grid gap-1"><label className="grid gap-1 text-sm">Instrument title<input className={field} value={draft.title} maxLength={200} onChange={e => update({ ...draft, title: e.target.value })}/></label>{titleRecommendations && <ProtocolRecommendations target="instrument title" {...titleRecommendations} onSelect={title => update({ ...draft, title })}/>}</div>
      <label className="text-sm">Import instrument JSON<input className="mt-1 block text-sm" type="file" accept=".json,application/json" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }}/></label>
      {!aiStudyId && <p className="text-sm">AI drafting requires eligible Pro access. You can still build and preview the instrument manually.</p>}
      {aiStudyId && <InstrumentAssistant studyId={aiStudyId} draft={draft} onAccept={update} field={field} secondary={secondary}/>}
      {draft.items.map((item, i) => <div key={i} className="grid gap-3 rounded-lg border border-black/10 p-3 dark:border-white/15">
        <div className="flex items-center justify-between"><h3 className="font-medium">Item {i + 1}</h3><button className={secondary} type="button" onClick={() => update({ ...draft, items: draft.items.filter((_, j) => j !== i) })} disabled={draft.items.length === 1}>Remove item</button></div>
        <label className="grid gap-1 text-sm">Variable identifier<input className={field} value={item.id} maxLength={64} onChange={e => patch(i, { ...item, id: e.target.value })}/></label>
        <label className="grid gap-1 text-sm">Question or field wording<textarea id={editorId+"-wording-"+i} aria-invalid={missing===i||undefined} aria-describedby={missing===i?editorId+"-issue":undefined} className={field} rows={2} value={item.label} maxLength={1000} onChange={e => patch(i, { ...item, label: e.target.value })}/></label>
        {missing===i && <p className="text-sm text-red-700 dark:text-red-300" id={editorId+"-issue"}>{message}</p>}
        {!!wordingChoices?.variables?.length && <details className="min-w-0 text-sm [overflow-wrap:anywhere]">
          <summary className="cursor-pointer font-medium underline underline-offset-4">Use a Protocol variable name as wording</summary>
          <p className="my-2 text-black/70 dark:text-white/70">{wordingChoices.source.kind === "draft"
            ? `Saved Protocol draft · Revision ${wordingChoices.source.revision}`
            : `Protocol version ${wordingChoices.source.version}`} · Copies text only. Check who can see the wording before publishing. Choose response type and coding separately.</p>
          <div className="grid max-h-60 gap-2 overflow-y-auto">
            {wordingChoices.variables.map(({name, context}, index) =>
              <button key={index} type="button" className={secondary+" text-left"}
                onClick={() => {
                  if (item.label===name || !item.label || window.confirm(`Replace item ${i+1} wording with “${name}”? Your current wording will be removed.`)) {
                    const source = wordingChoices.source;
                    const version = source.kind==="draft" ? `Saved Protocol draft · Revision ${source.revision}` : `Protocol version ${source.version}`;
                    const hint = [version, name, context].filter(Boolean).join(" · ");
                    if (item.label===name) setHints(new Map(hints).set(item,hint));
                    else patch(i, {...item, label:name}, hint);
                  }
                }}>
                {item.label === name ? "Show reminder" : item.label ? "Replace wording" : "Use"} · {name}
                {context && <span className="block text-xs font-normal">{context}</span>}
              </button>)}
          </div>
        </details>}
        {hints.has(item)&&<p role="status" className="border-l-2 border-black/20 pl-3 text-sm [overflow-wrap:anywhere] dark:border-white/30">
          Wording only · {hints.get(item)}. Check the audience, response type and codes. This reminder is temporary.
        </p>}
        <label className="grid gap-1 text-sm">Response type<select className={field} value={item.type} onChange={e => changeType(i, e.target.value as ItemType)}>{ITEM_TYPES.map(t => <option key={t} value={t}>{t.replaceAll("_", " ")}</option>)}</select></label>
        {item.options?.map((o, j) => <div key={j} className="grid gap-2 sm:grid-cols-[1fr_2fr_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-xs">Option {j + 1} ID<input className={field} value={o.id} maxLength={64} onChange={e => option(i, j, { ...o, id: e.target.value })}/></label>
          <label className="grid gap-1 text-xs">Label<input className={field} value={o.label} maxLength={300} onChange={e => option(i, j, { ...o, label: e.target.value })}/></label>
          <label className="grid gap-1 text-xs">Code<input className={field} type="number" value={Number.isFinite(o.code) ? o.code : ""} onChange={e => option(i, j, { ...o, code: e.target.value === "" ? NaN : Number(e.target.value) })}/></label>
          <button className={secondary} type="button" disabled={item.options!.length <= 2} onClick={() => patch(i, { ...item, options: item.options!.filter((_, k) => k !== j) })}>Remove</button>
        </div>)}
        {item.options && <button className={secondary} type="button" disabled={item.options.length >= 50} onClick={() => { const codes = new Set(item.options!.map(o => o.code)); let code = 1; while (codes.has(code)) code++; patch(i, { ...item, options: [...item.options!, { id: `option_${crypto.randomUUID().replaceAll("-", "")}`, label: "", code }] }); }}>Add option</button>}
      </div>)}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={draft.items.length >= 100} onClick={() => update({ ...draft, items: [...draft.items, { id: `item_${crypto.randomUUID().replaceAll("-", "")}`, type: "text", label: "" }] })}>Add item</button>
        <button type="button" className={secondary} onClick={previewDraft}>Preview instrument</button>
        <button type="button" className={secondary} onClick={() => { const d = checked(); if (d) downloadJson("instrument-draft.json", d); }}>Export JSON</button>
      </div>
      {preview && <div className={panel}><h3 className="font-medium">Preview — responses are not saved</h3><button type="button" className={secondary} onClick={()=>{setPreview(null);setPreviewAnswers({});}}>Close preview</button><ResponseFields definition={preview} answers={previewAnswers} onChange={setPreviewAnswers}/></div>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>I reviewed the wording, variable identifiers and codes. Published versions are immutable; changed measurements need distinct identifiers.</label>
      <div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={async () => { try { setMissing(null); validateDraft(draft); setMessage(""); setSaving(true); if (await onSave(draft)) setSavedDefinition(JSON.stringify(draft)); } catch (e) { setMessage((e as Error).message); } finally { setSaving(false); } }}>Save draft</button><button type="button" className={button} disabled={!confirmed} onClick={() => { const d = checked(); if (d) void onPublish(d); }}>Publish instrument</button><button type="button" className={secondary} onClick={() => { if (!dirty || window.confirm("Discard unsaved draft changes?")) onCancel(); }}>Close draft</button></div>
    </fieldset>
    {message && <p role="alert" className="mt-3 text-sm">{missing===null ? message :
      <button type="button" className="underline" onClick={()=>document.getElementById(editorId+"-wording-"+missing)?.focus()}>Go to item {missing+1} to enter wording for preview</button>}</p>}
  </section>;
}
