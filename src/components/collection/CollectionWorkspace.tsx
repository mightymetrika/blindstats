"use client";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PAGE_SIZE, parseDefinition, validateAnswers, type Answers, type Definition, type Instrument, type Lists, type Occasion, type TaskDetail, type Unit } from "@/lib/collection/model";
import { InstrumentEditor, button, downloadJson, field, panel, secondary } from "./InstrumentEditor";
import { ResponseFields } from "./ResponseFields";

type Kind = keyof Lists;
const kinds: Kind[] = ["units", "instruments", "occasions", "tasks"];
const titles: Record<Kind, string> = { units: "Research units", instruments: "Published instruments", occasions: "Collection occasions", tasks: "Collection tasks" };
function safeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "code" in e) {
    if (e.code === "42501") return "Collection access denied or unavailable for this Study.";
    if (e.code === "BS001") return "The Study sponsor has insufficient hosted collection allowance. Existing records remain readable.";
    if (e.code === "P0001" && "message" in e && typeof e.message === "string") return e.message;
  }
  return "The collection request or refresh failed. A write may have completed; refresh before retrying.";
}

export function CollectionWorkspace({ studyId, archived, initial }: { studyId: string; archived: boolean; initial: Lists }) {
  const [lists, setLists] = useState(initial);
  const [offsets, setOffsets] = useState<Record<Kind, number>>({ units: 0, instruments: 0, occasions: 0, tasks: 0 });
  const [busy, setBusy] = useState(false), locked = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [researchId, setResearchId] = useState(""), [unitType, setUnitType] = useState(""), [parent, setParent] = useState<Unit | null>(null);
  const [occasionLabel, setOccasionLabel] = useState("");
  const [unit, setUnit] = useState<Unit | null>(null), [instrument, setInstrument] = useState<Instrument | null>(null), [occasion, setOccasion] = useState<Occasion | null>(null);
  const [draft, setDraft] = useState<{ id: string; version: number; definition?: Definition } | null>(null);
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [answers, setAnswers] = useState<Answers>({}), [reason, setReason] = useState("");
  const [history, setHistory] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(1);
  const [revisionView, setRevisionView] = useState<TaskDetail | null>(null);

  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await createClient().rpc(name, { p_study_id: studyId, ...args });
    if (error) throw error;
    if (data === null) throw new Error("Collection response was unavailable.");
    return data as T;
  }
  async function run(work: () => Promise<void>, success?: string): Promise<boolean> {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(""); setMessage("");
    try { await work(); if (success) setMessage(success); return true; }
    catch (e) { setError(safeError(e)); return false; }
    finally { locked.current = false; setBusy(false); }
  }
  async function reload<K extends Kind>(kind: K, offset = offsets[kind]) {
    const rows = await rpc<Lists[K]>("collection_list_v1", { p_kind: kind, p_offset: offset });
    setLists(prev => ({ ...prev, [kind]: rows })); setOffsets(prev => ({ ...prev, [kind]: offset }));
  }
  function pager(kind: Kind) {
    return <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><button className={secondary} disabled={busy || offsets[kind] === 0} onClick={() => void run(() => reload(kind, Math.max(0, offsets[kind] - PAGE_SIZE)))}>Previous</button><span>Page {Math.floor(offsets[kind] / PAGE_SIZE) + 1}</span><button className={secondary} disabled={busy || lists[kind].length <= PAGE_SIZE} onClick={() => void run(() => reload(kind, offsets[kind] + PAGE_SIZE))}>Next</button><button className={secondary} disabled={busy} onClick={() => void run(() => reload(kind))}>Refresh</button></div>;
  }
  function openTask(detail: TaskDetail) {
    parseDefinition(detail.definition);
    setTask(detail); setAnswers(detail.response?.answers ?? {}); setReason(""); setHistory(false); setRevisionView(null); setHistoryRevision(Math.max(1, detail.latest_revision));
  }
  return <div className="mt-6 grid gap-6">
    <section className={panel}><p className="text-sm">Synthetic research data only. Hosted collection is access-controlled, not end-to-end encrypted. Do not enter real participant information. {archived ? "This Study is archived; collection records are read-only." : "Initial access is restricted to Study administrators."}</p></section>
    <div aria-live="polite" className="sticky top-0 z-10 rounded-lg bg-background text-sm"><p className="text-sm" role="status">{busy ? "Working…" : message}</p>{error && <p className="border border-red-500/40 p-2" role="alert">{error}</p>}</div>
    {kinds.map(kind => <section className={panel} key={kind}>
      <h2 className="text-lg font-semibold">{titles[kind]}</h2>
      {kind === "units" && <>
        {!archived && <form className="mt-3 grid gap-3" onSubmit={e => { e.preventDefault(); void run(async () => { await rpc("collection_register_unit_v1", { p_research_id: researchId.trim(), p_unit_type: unitType.trim(), p_parent_id: parent?.id ?? null }); setResearchId(""); setUnitType(""); setParent(null); await reload("units", 0); }, "Research unit registered."); }}>
          <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Pseudonymous research ID<input className={field} value={researchId} required maxLength={128} onChange={e => setResearchId(e.target.value)}/></label><label className="grid gap-1 text-sm">Unit type<input className={field} value={unitType} required maxLength={80} placeholder="e.g. participant, school, specimen" onChange={e => setUnitType(e.target.value)}/></label></div>
          <p className="text-sm">Parent unit: {parent?.research_id ?? "None"} {parent && <button type="button" className="underline" onClick={() => setParent(null)}>Clear</button>}</p>
          <div><button className={button} disabled={busy}>Register research unit</button></div>
        </form>}
        <ul className="mt-4 grid gap-2">{lists.units.slice(0, PAGE_SIZE).map(u => <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span className="break-all">{u.research_id} · {u.unit_type}{u.parent_id ? " · child unit" : ""}</span>{!archived && <div className="flex gap-2"><button className={secondary} disabled={busy} onClick={() => setParent(u)}>Use as parent</button><button className={secondary} disabled={busy} onClick={() => setUnit(u)}>Select for task</button></div>}</li>)}</ul>
      </>}
      {kind === "instruments" && <>
        {!archived && <button className={`${button} mt-3`} disabled={busy || !!draft} onClick={() => setDraft({ id: crypto.randomUUID(), version: 0 })}>Create instrument</button>}
        <ul className="mt-4 grid gap-2">{lists.instruments.slice(0, PAGE_SIZE).map(i => <li key={`${i.instrument_id}:${i.version}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span>{i.title} · v{i.version}</span><div className="flex flex-wrap gap-2"><button className={secondary} disabled={busy} onClick={() => void run(async () => { const v = await rpc<{ definition: Definition }>("collection_get_instrument_v1", { p_instrument_id: i.instrument_id, p_version: i.version }); downloadJson(`instrument-${i.instrument_id}-v${i.version}.json`, parseDefinition(v.definition)); })}>Export JSON</button>{!archived && <><button className={secondary} disabled={busy || !!draft} onClick={() => void run(async () => { const v = await rpc<{ definition: Definition }>("collection_get_instrument_v1", { p_instrument_id: i.instrument_id, p_version: i.version }); setDraft({ id: i.instrument_id, version: i.version, definition: parseDefinition(v.definition) }); })}>Revise</button><button className={secondary} disabled={busy} onClick={() => setInstrument(i)}>Select for task</button></>}</div></li>)}</ul>
        {draft && !archived && <div className="mt-4"><InstrumentEditor key={`${draft.id}:${draft.version}`} initial={draft.definition} version={draft.version} disabled={busy} onCancel={() => setDraft(null)} onPublish={definition => run(async () => { await rpc("collection_publish_v1", { p_instrument_id: draft.id, p_expected_version: draft.version, p_definition: definition }); setDraft(null); await reload("instruments", 0); }, "Instrument published.")}/></div>}
      </>}
      {kind === "occasions" && <>
        {!archived && <form className="mt-3 grid gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { await rpc("collection_create_occasion_v1", { p_label: occasionLabel.trim() }); setOccasionLabel(""); await reload("occasions", 0); }, "Collection occasion created."); }}><label className="grid gap-1 text-sm">Occasion label<input className={field} value={occasionLabel} required maxLength={120} placeholder="e.g. Baseline, Week 4" onChange={e => setOccasionLabel(e.target.value)}/></label><div><button className={button} disabled={busy}>Create occasion</button></div></form>}
        <ul className="mt-4 grid gap-2">{lists.occasions.slice(0, PAGE_SIZE).map(o => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span>{o.label}</span>{!archived && <button className={secondary} disabled={busy} onClick={() => setOccasion(o)}>Select for task</button>}</li>)}</ul>
      </>}
      {kind === "tasks" && <>
        {!archived && <div className="mt-3 grid gap-2 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15"><p>Select a research unit, published instrument and occasion above to schedule an assessment.</p><p>Unit: {unit?.research_id ?? "Not selected"} {unit && <button type="button" className="underline" onClick={() => setUnit(null)}>Clear</button>}</p><p>Instrument: {instrument ? `${instrument.title} v${instrument.version}` : "Not selected"} {instrument && <button type="button" className="underline" onClick={() => setInstrument(null)}>Clear</button>}</p><p>Occasion: {occasion?.label ?? "Not selected"} {occasion && <button type="button" className="underline" onClick={() => setOccasion(null)}>Clear</button>}</p><div><button className={button} disabled={busy || !unit || !instrument || !occasion} onClick={() => { if (unit && instrument && occasion) void run(async () => { const id = await rpc<string>("collection_schedule_v1", { p_unit_id: unit.id, p_occasion_id: occasion.id, p_instrument_id: instrument.instrument_id, p_version: instrument.version }); await reload("tasks", 0); openTask(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: id })); }, "Collection task scheduled."); }}>Schedule collection task</button></div></div>}
        <ul className="mt-4 grid gap-2">{lists.tasks.slice(0, PAGE_SIZE).map(t => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span>{t.research_id} · {t.occasion} · {t.title} v{t.instrument_version} · {t.revision ? `Recorded (revision ${t.revision})` : "Not yet recorded"}</span><button className={secondary} disabled={busy} onClick={() => void run(async () => openTask(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: t.id })))}>Open task</button></li>)}</ul>
        {task && <div className={`${panel} mt-4`}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{task.research_id} — {task.occasion}: {task.definition.title} v{task.instrument_version}</h3><button className={secondary} disabled={busy} onClick={() => setTask(null)}>Close task</button></div>
          <p className="mt-2 text-sm">{task.latest_revision ? `Current response revision ${task.latest_revision}` : "No response recorded"}</p>
          {task.response && <p className="mt-1 text-xs">Recorded at {new Date(task.response.recorded_at).toLocaleString()}{task.response.reason ? ` · Correction: ${task.response.reason}` : ""}</p>}
          <ResponseFields definition={task.definition} answers={answers} onChange={setAnswers} disabled={archived || busy}/>
          {!archived && <>{task.latest_revision > 0 && <label className="mt-3 grid gap-1 text-sm">Reason for correction<textarea className={field} rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>}<button className={`${button} mt-3`} disabled={busy} onClick={() => void run(async () => { validateAnswers(task.definition, answers); if (task.latest_revision && !reason.trim()) throw new Error("Enter a correction reason."); await rpc("collection_record_v1", { p_task_id: task.id, p_expected_revision: task.latest_revision, p_answers: answers, p_reason: task.latest_revision ? reason.trim() : null }); openTask(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: task.id })); await reload("tasks"); }, "Response recorded.")}>{task.latest_revision ? "Record correction" : "Record response"}</button></>}
          {task.response && <button type="button" className={`${secondary} mt-3`} disabled={busy} onClick={() => downloadJson(`collection-${task.id}-revision-${task.response!.revision}.json`, task)}>Export recorded response JSON</button>}
          {task.latest_revision > 0 && <div className="mt-3"><button className={secondary} disabled={busy} onClick={() => { setHistory(!history); setRevisionView(null); }}> {history ? "Close history" : "View response history"}</button>{history && <div className="mt-3 grid gap-2"><label className="grid gap-1 text-sm">Revision number<input className={field} type="number" min={1} max={task.latest_revision} value={historyRevision} onChange={e => setHistoryRevision(Number(e.target.value))}/></label><button className={secondary} disabled={busy || !Number.isInteger(historyRevision) || historyRevision < 1 || historyRevision > task.latest_revision} onClick={() => void run(async () => setRevisionView(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: task.id, p_revision: historyRevision })))}>Load revision</button>{revisionView?.response && <div className={panel}><p className="text-sm">Revision {revisionView.response.revision} · {new Date(revisionView.response.recorded_at).toLocaleString()} · {revisionView.response.reason ?? "Initial entry"}</p><ResponseFields definition={revisionView.definition} answers={revisionView.response.answers} onChange={() => undefined} disabled/><button className={`${secondary} mt-3`} onClick={() => downloadJson(`collection-${task.id}-revision-${revisionView.response!.revision}.json`, revisionView)}>Export revision JSON</button></div>}</div>}</div>}
        </div>}
      </>}
      {!lists[kind].length && <p className="mt-3 text-sm text-black/60 dark:text-white/60">No records on this page.</p>}
      {pager(kind)}
    </section>)}
  </div>;
}
