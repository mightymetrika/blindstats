"use client";
import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PAGE_SIZE, blankDefinition, parseDefinition, validateAnswers, type Answers, type Definition, type Instrument, type Lists, type Occasion, type TaskDetail, type Unit, type SavedDraft, type TaskGrant } from "@/lib/collection/model";
import { InstrumentEditor, button, downloadJson, field, panel, secondary } from "./InstrumentEditor";
import { singleRecommendation, type CollectionProtocolDefaults } from "@/lib/collection/protocol-defaults";
import { UnitRegistrationForm } from "./UnitRegistrationForm";
import { ProtocolRecommendations } from "./ProtocolRecommendations";
import { ResponseFields } from "./ResponseFields";
import { EnrollmentLink } from "./EnrollmentLink";
import { buildCollectionExport, type ExportSnapshot } from "@/lib/collection/export";

type Kind = keyof Lists;
const kinds: Kind[] = ["units", "instruments", "occasions", "tasks"];
const titles: Record<Kind, string> = { units: "Research units", instruments: "Published instruments", occasions: "Collection occasions", tasks: "Collection tasks" };
function safeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "code" in e) {
    if (e.code === "42501") return "Collection access denied or unavailable for this Study.";
    if (e.code === "BS001") return "The Study sponsor has insufficient collection allowance for this operation. Existing records remain readable; contact the sponsor or support if collection must continue.";
    if (e.code === "P0001" && "message" in e && typeof e.message === "string") return e.message;
  }
  return "The collection request or refresh failed. A write may have completed; refresh before retrying.";
}

export function CollectionWorkspace({ studyId, archived, initial, initialDrafts, admin, aiAvailable = false, protocolDefaults, initialTask = null }: { studyId: string; archived: boolean; initial: Lists; initialDrafts: SavedDraft[]; admin: boolean; aiAvailable?: boolean; protocolDefaults?: CollectionProtocolDefaults | null; initialTask?: TaskDetail | null }) {
  const recommendations = admin && !archived ? protocolDefaults : null;
  const defaultUnitType = singleRecommendation(recommendations?.unitTypes);
  const [lists, setLists] = useState(initial);
  const [developmentOpen, setDevelopmentOpen] = useState(initialDrafts.length > 0 || (!archived && initial.instruments.length === 0));
  const [collectionOpen, setCollectionOpen] = useState(true);
  const focusEditor = useCallback((node: HTMLDivElement | null) => {
    if (node) { node.focus({ preventScroll: true }); node.scrollIntoView?.({ block: "start" }); }
  }, []);
  const [offsets, setOffsets] = useState<Record<Kind, number>>({ units: 0, instruments: 0, occasions: 0, tasks: 0 });
  const [busy, setBusy] = useState(false), locked = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [researchId, setResearchId] = useState(""), [unitType, setUnitType] = useState(() => defaultUnitType), [parent, setParent] = useState<Unit | null>(null);
  const [occasionLabel, setOccasionLabel] = useState("");
  const [unit, setUnit] = useState<Unit | null>(null), [instrument, setInstrument] = useState<Instrument | null>(null), [occasion, setOccasion] = useState<Occasion | null>(null);
  const [draft, setDraft] = useState<{ id: string; version: number; revision: number; definition?: Definition; newInstrument?: boolean } | null>(null);
  const [drafts, setDrafts] = useState(initialDrafts), [draftOffset, setDraftOffset] = useState(0);
  const [grants, setGrants] = useState<TaskGrant[] | null>(null), [grantOffset, setGrantOffset] = useState(0), [email, setEmail] = useState("");
  const [exportTarget, setExportTarget] = useState<Instrument | null>(null), [exportOccasion, setExportOccasion] = useState("");
  const [exportResearchIds, setExportResearchIds] = useState<string[]>([]);
  const [unitSearch, setUnitSearch] = useState("");
  const [unitSearchPage, setUnitSearchPage] = useState<{ query: string; offset: number; rows: Unit[] } | null>(null);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [prepared, setPrepared] = useState<(ReturnType<typeof buildCollectionExport> & { assessmentCount: number; dataRowCount: number }) | null>(null);
  const [discard, setDiscard] = useState<string | null>(null);
  const [task, setTask] = useState<TaskDetail | null>(initialTask);
  const [answers, setAnswers] = useState<Answers>(initialTask?.response?.answers ?? {}), [reason, setReason] = useState("");
  const [history, setHistory] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(Math.max(1, initialTask?.latest_revision ?? 0));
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
    const rows = await rpc<Lists[K]>(admin ? "collection_list_v1" : "collection_my_tasks_v1", admin ? { p_kind: kind, p_offset: offset } : { p_offset: offset });
    setLists(prev => ({ ...prev, [kind]: rows })); setOffsets(prev => ({ ...prev, [kind]: offset }));
  }
  function pager(kind: Kind) {
    return <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">{(offsets[kind] > 0 || lists[kind].length > PAGE_SIZE) && <><button className={secondary} disabled={busy || offsets[kind] === 0} onClick={() => void run(() => reload(kind, Math.max(0, offsets[kind] - PAGE_SIZE)))}>Previous</button><span>Page {Math.floor(offsets[kind] / PAGE_SIZE) + 1}</span><button className={secondary} disabled={busy || lists[kind].length <= PAGE_SIZE} onClick={() => void run(() => reload(kind, offsets[kind] + PAGE_SIZE))}>Next</button></>}<button className={secondary} disabled={busy} onClick={() => void run(() => reload(kind))}>Refresh</button></div>;
  }
  async function searchExportUnits(query: string, offset = 0) {
    const rows = await rpc<Unit[]>("collection_search_units_v1", { p_query: query, p_offset: offset });
    setUnitSearchPage({ query, offset, rows });
  }
  function changeExportResearchIds(ids: string[]) {
    setExportResearchIds(ids); setPrepared(null);
  }
  function resetExportFilters() {
    setExportOccasion(""); setExportResearchIds([]); setUnitSearch(""); setUnitSearchPage(null); setPrepared(null);
  }
  async function reloadDrafts(offset = draftOffset) {
    setDrafts(await rpc<SavedDraft[]>("collection_list_drafts_v1", { p_offset: offset })); setDraftOffset(offset);
  }
  async function reloadGrants(taskId: string, offset = 0) {
    setGrants(await rpc<TaskGrant[]>("collection_task_grants_v1", { p_task_id: taskId, p_offset: offset })); setGrantOffset(offset);
  }
  function downloadCsv(name: string, contents: string, type = "text/csv;charset=utf-8") {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
  }
  const responseDirty = task && (reason !== "" || JSON.stringify(answers) !== JSON.stringify(task.response?.answers ?? {}));
  function canLeaveTask() {
    return !responseDirty || window.confirm("Discard unsaved response changes and the correction reason?");
  }
  function openTask(detail: TaskDetail) {
    parseDefinition(detail.definition);
    setGrants(null); setGrantOffset(0); setEmail("");
    setTask(detail); setAnswers(detail.response?.answers ?? {}); setReason(""); setHistory(false); setRevisionView(null); setHistoryRevision(Math.max(1, detail.latest_revision));
  }
  return <div className="mt-6 grid gap-6">
    <section className={panel}><p className="text-sm">Synthetic research data only. Hosted collection is access-controlled, not end-to-end encrypted. Do not enter real participant information. {archived ? "This Study is archived; collection records are read-only." : admin ? "Manage instruments, research units and assigned personnel." : "Only assessments explicitly assigned to your account are available."}</p></section>
    <div aria-live="polite" className={busy || message || error ? "sticky top-0 z-10 rounded-lg bg-background text-sm" : "sr-only"}><p className="text-sm" role="status">{busy ? "Working…" : message}</p>{error && <p className="border border-red-500/40 p-2" role="alert">{error}</p>}</div>
    {admin && <section className={panel}>
      <h2 className="text-lg font-semibold"><button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={developmentOpen} onClick={() => setDevelopmentOpen(open => !open)}>Instrument development<span aria-hidden="true">{developmentOpen ? "▾" : "▸"}</span></button></h2>
      <div hidden={!developmentOpen}>
        {!archived && <button className={`${button} mt-3`} disabled={busy || !!draft} onClick={() => setDraft({ id: crypto.randomUUID(), version: 0, revision: 0, newInstrument: true, definition: { ...blankDefinition(), title: singleRecommendation(recommendations?.instrumentTitles) } })}>Create instrument</button>}
        <div className="mt-4 border-t border-black/10 pt-3 dark:border-white/15">
          <h3 className="font-medium">Saved drafts</h3>
          {!drafts.length && <p className="mt-2 text-sm">No saved drafts on this page.</p>}
          <ul className="mt-2 grid gap-2">{drafts.slice(0, PAGE_SIZE).map(d => <li key={d.instrument_id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{d.title || "Untitled instrument"} · draft for v{d.base_version + 1}</span><div className="flex flex-wrap gap-2">
            {!archived && <button className={secondary} disabled={busy || !!draft} onClick={() => void run(async () => { const saved = await rpc<SavedDraft & {definition: Definition}>("collection_get_draft_v1", { p_instrument_id: d.instrument_id }); setDraft({ id: saved.instrument_id, version: saved.base_version, revision: saved.revision, definition: saved.definition }); })}>Resume draft</button>}
            <button className={secondary} disabled={busy} onClick={() => void run(async () => { const saved = await rpc<SavedDraft & {definition: Definition}>("collection_get_draft_v1", { p_instrument_id: d.instrument_id }); downloadJson(`instrument-${saved.instrument_id}-draft.json`, saved.definition); })}>Download draft JSON</button>
            {!archived && !draft && (discard === d.instrument_id ? <><button className={secondary} disabled={busy} onClick={() => void run(async () => { await rpc("collection_discard_draft_v1", { p_instrument_id: d.instrument_id, p_expected_revision: d.revision }); setDiscard(null); await reloadDrafts(0); }, "Draft discarded.")}>Confirm discard</button><button className={secondary} onClick={() => setDiscard(null)}>Cancel</button></> : <button className={secondary} disabled={busy} onClick={() => setDiscard(d.instrument_id)}>Discard draft</button>)}
          </div></li>)}</ul>
          <div className="mt-2 flex gap-2 text-sm">{(draftOffset > 0 || drafts.length > PAGE_SIZE) && <><button className={secondary} disabled={busy || draftOffset === 0} onClick={() => void run(() => reloadDrafts(Math.max(0, draftOffset - PAGE_SIZE)))}>Previous drafts</button><button className={secondary} disabled={busy || drafts.length <= PAGE_SIZE} onClick={() => void run(() => reloadDrafts(draftOffset + PAGE_SIZE))}>Next drafts</button></>}<button className={secondary} disabled={busy} onClick={() => void run(() => reloadDrafts())}>Refresh drafts</button></div>
        </div>
        {draft && !archived && <div ref={focusEditor} tabIndex={-1} className="mt-4 scroll-mt-16"><InstrumentEditor key={`${draft.id}:${draft.version}`} initial={draft.definition} titleRecommendations={draft.newInstrument ? { values: recommendations?.instrumentTitles, source: recommendations?.source } : undefined} aiStudyId={aiAvailable ? studyId : undefined} version={draft.version} disabled={busy} onCancel={() => setDraft(null)} onSave={definition => run(async () => { const revision = await rpc<number>("collection_save_draft_v1", { p_instrument_id: draft.id, p_base_version: draft.version, p_expected_revision: draft.revision, p_definition: definition }); setDraft({ ...draft, revision, definition }); await reloadDrafts(0); }, "Draft saved.")} onPublish={definition => run(async () => { await rpc("collection_publish_draft_v1", { p_instrument_id: draft.id, p_expected_version: draft.version, p_expected_revision: draft.revision, p_definition: definition }); setDraft(null); await reload("instruments", 0); await reloadDrafts(0); }, "Instrument published.")}/></div>}
      </div>
    </section>}
    <section className={admin ? panel : undefined}>
      {admin && <h2 className="text-lg font-semibold"><button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={collectionOpen} onClick={() => setCollectionOpen(open => !open)}>Collection records<span aria-hidden="true">{collectionOpen ? "▾" : "▸"}</span></button></h2>}
      <div hidden={admin && !collectionOpen}><div className={admin ? "mt-4 grid gap-6" : "grid gap-6"}>
    {(admin ? kinds : kinds.filter(k => k === "tasks")).map(kind => <section className={panel} key={kind}>
      {admin ? <h3 className="text-lg font-semibold">{titles[kind]}</h3> : <h2 className="text-lg font-semibold">{titles[kind]}</h2>}
      {kind === "units" && <>
        {!archived && <UnitRegistrationForm researchId={researchId} unitType={unitType} parent={parent} busy={busy} recommendations={recommendations} onResearchId={setResearchId} onUnitType={setUnitType} onClearParent={() => setParent(null)} onRegister={() => void run(async () => { await rpc("collection_register_unit_v1", { p_research_id: researchId.trim(), p_unit_type: unitType.trim(), p_parent_id: parent?.id ?? null }); setResearchId(""); setUnitType(defaultUnitType); setParent(null); await reload("units", 0); }, "Research unit registered.")}/>}
        <ul className="mt-4 grid gap-2">{lists.units.slice(0, PAGE_SIZE).map(u => <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span className="break-all">{u.research_id} · {u.unit_type}{u.parent_id ? " · child unit" : ""}</span>{!archived && <div className="flex gap-2"><button className={secondary} disabled={busy} onClick={() => setParent(u)}>Use as parent</button><button className={secondary} disabled={busy} onClick={() => setUnit(u)}>Select for task</button></div>}</li>)}</ul>
      </>}
      {kind === "instruments" && <>
        <ul className="mt-4 grid gap-2">{lists.instruments.slice(0, PAGE_SIZE).map(i => <li key={`${i.instrument_id}:${i.version}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span>{i.title} · v{i.version}</span><div className="flex flex-wrap gap-2"><button className={secondary} disabled={busy} onClick={() => void run(async () => { const v = await rpc<{ definition: Definition }>("collection_get_instrument_v1", { p_instrument_id: i.instrument_id, p_version: i.version }); downloadJson(`instrument-${i.instrument_id}-v${i.version}.json`, parseDefinition(v.definition)); })}>Export JSON</button><button className={secondary} disabled={busy} onClick={() => { setExportTarget(i); resetExportFilters(); setAdvancedFiltersOpen(false); }}>Prepare CSV export</button>{!archived && <><button className={secondary} disabled={busy || !!draft} onClick={() => void run(async () => { const v = await rpc<{ definition: Definition }>("collection_get_instrument_v1", { p_instrument_id: i.instrument_id, p_version: i.version }); setDevelopmentOpen(true); setDraft({ id: i.instrument_id, version: i.version, revision: 0, definition: parseDefinition(v.definition) }); })}>Revise</button><button className={secondary} disabled={busy} onClick={() => setInstrument(i)}>Select for task</button></>}</div></li>)}</ul>
        {exportTarget && <div className={`${panel} mt-4 grid gap-3`}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Export {exportTarget.title} v{exportTarget.version}</h3><button className={secondary} disabled={busy} onClick={() => { setExportTarget(null); setPrepared(null); }}>Close export</button></div>
          <p className="text-sm">Includes scheduled assessments, explicit missing values and the latest response revision at preparation time. Up to 1,000 assessments and 8 MiB per export. Use the occasion list pagination below to find other occasions.</p>
          <div className="grid gap-2 rounded-lg border border-black/10 p-3 dark:border-white/15">
            <h4 className="text-sm font-medium">Filters (optional)</h4>
            <label className="grid gap-1 text-sm">Collection occasion<select className={field} disabled={busy} value={exportOccasion} onChange={e => { setExportOccasion(e.target.value); setPrepared(null); }}><option value="">All occasions</option>{exportOccasion && !lists.occasions.slice(0, PAGE_SIZE).some(o => o.id === exportOccasion) && <option value={exportOccasion}>Previously selected occasion</option>}{lists.occasions.slice(0, PAGE_SIZE).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
            <button type="button" className="justify-self-start text-left text-sm font-medium" disabled={busy} aria-expanded={advancedFiltersOpen} onClick={() => { setAdvancedFiltersOpen(!advancedFiltersOpen); if (!advancedFiltersOpen && !unitSearchPage) void run(() => searchExportUnits(unitSearch.trim())); }}><span aria-hidden="true">{advancedFiltersOpen ? "▾" : "▸"}</span> Advanced filters{exportResearchIds.length ? ` (${exportResearchIds.length} selected)` : ""}</button>
            {advancedFiltersOpen && <div className="grid gap-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">Research units: {exportResearchIds.length ? `${exportResearchIds.length} selected` : "All research units"}</span>{exportResearchIds.length > 0 && <button type="button" className={secondary} disabled={busy} onClick={() => changeExportResearchIds([])}>Clear selection</button>}</div>
              {exportResearchIds.length > 0 && <ul aria-label="Selected research units" className="flex flex-wrap gap-2">{exportResearchIds.map(id => <li key={id}><button type="button" className={secondary} disabled={busy} aria-label={`Remove ${id}`} onClick={() => changeExportResearchIds(exportResearchIds.filter(value => value !== id))}>{id} <span aria-hidden="true">×</span></button></li>)}</ul>}
              <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void run(() => searchExportUnits(unitSearch.trim())); }}><label className="grid flex-1 gap-1">Search research IDs<input className={field} maxLength={128} disabled={busy} placeholder="Search IDs…" value={unitSearch} onChange={e => setUnitSearch(e.target.value)}/></label><button className={secondary} disabled={busy}>Search</button></form>
              {unitSearchPage && unitSearchPage.query === unitSearch.trim() && <>
                {unitSearchPage.rows.length === 0 ? <p>No matching research units.</p> : <ul aria-label="Matching research units" className="grid max-h-64 gap-2 overflow-auto rounded-lg border border-black/10 p-2 dark:border-white/15">{unitSearchPage.rows.slice(0, PAGE_SIZE).map(u => <li key={u.id}><label className="flex items-center gap-2"><input type="checkbox" checked={exportResearchIds.includes(u.research_id)} disabled={busy || (exportResearchIds.length >= 1000 && !exportResearchIds.includes(u.research_id))} onChange={e => changeExportResearchIds(e.target.checked ? [...exportResearchIds, u.research_id] : exportResearchIds.filter(id => id !== u.research_id))}/><span className="break-all">{u.research_id} · {u.unit_type}</span></label></li>)}</ul>}
                <div className="flex flex-wrap items-center gap-2"><button type="button" className={secondary} disabled={busy || unitSearchPage.offset === 0} onClick={() => void run(() => searchExportUnits(unitSearchPage.query, Math.max(0, unitSearchPage.offset - PAGE_SIZE)))}>Previous results</button><span>Page {Math.floor(unitSearchPage.offset / PAGE_SIZE) + 1}</span><button type="button" className={secondary} disabled={busy || unitSearchPage.rows.length <= PAGE_SIZE} onClick={() => void run(() => searchExportUnits(unitSearchPage.query, unitSearchPage.offset + PAGE_SIZE))}>Next results</button></div>
              </>}
              {exportResearchIds.length >= 1000 && <p>1,000 research units selected (maximum).</p>}
            </div>}
            {(exportOccasion !== "" || exportResearchIds.length > 0) && <button type="button" className={`${secondary} justify-self-end`} disabled={busy} onClick={() => { setExportOccasion(""); changeExportResearchIds([]); }}>Clear filters</button>}
          </div>
          <div><button className={button} disabled={busy} onClick={() => void run(async () => { setPrepared(null); const result = await rpc<ExportSnapshot>("collection_export_v2", { p_instrument_id: exportTarget.instrument_id, p_version: exportTarget.version, p_occasion_id: exportOccasion || null, p_research_ids: exportResearchIds.length ? exportResearchIds : null }); setPrepared({ ...buildCollectionExport(result), assessmentCount: result.rows.length, dataRowCount: result.rows.length * result.definition.items.length }); }, "Export prepared.")}>Prepare snapshot</button></div>
          {prepared && <><p role="status" className="text-sm font-medium">{prepared.assessmentCount} matching {prepared.assessmentCount === 1 ? "assessment" : "assessments"} · {prepared.dataRowCount} data {prepared.dataRowCount === 1 ? "row" : "rows"}</p><p className="text-sm">Download the three files from this same snapshot. CSV text with formula-like prefixes is escaped for spreadsheet safety; the JSON contains exact original values.</p>{prepared.assignmentWorkflowId && <p className="text-sm">The data CSV includes the assignment-unit join key, but no allocations. Obtain any allocation CSV through authorized revelation in <Link className="underline" href={`/studies/${studyId}/randomization`}>Random assignment</Link>. Use the existing <Link className="underline" href={`/studies/${studyId}`}>Study blinding workflow</Link> to prepare the research package. Do not send unblinded allocations to blinded analysts.</p>}<div className="flex flex-wrap gap-2"><button className={secondary} onClick={() => downloadCsv(`collection-${exportTarget.instrument_id}-v${exportTarget.version}-data.csv`, prepared.dataCsv)}>Download data CSV</button><button className={secondary} onClick={() => downloadCsv(`collection-${exportTarget.instrument_id}-v${exportTarget.version}-codebook.csv`, prepared.codebookCsv)}>Download codebook CSV</button><button className={secondary} onClick={() => downloadCsv(`collection-${exportTarget.instrument_id}-v${exportTarget.version}-snapshot.json`, prepared.snapshotJson, "application/json")}>Download snapshot JSON</button></div></>}
        </div>}
      </>}
      {kind === "occasions" && <>
        {!archived && <form className="mt-3 grid gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { await rpc("collection_create_occasion_v1", { p_label: occasionLabel.trim() }); setOccasionLabel(""); await reload("occasions", 0); }, "Collection occasion created."); }}><label className="grid gap-1 text-sm">Occasion label<input className={field} value={occasionLabel} required maxLength={120} placeholder="e.g. Baseline, Week 4" onChange={e => setOccasionLabel(e.target.value)}/></label><ProtocolRecommendations target="occasion label" values={recommendations?.occasionLabels} source={recommendations?.source} disabled={busy} onSelect={setOccasionLabel}/><div><button className={button} disabled={busy}>Create occasion</button></div></form>}
        <ul className="mt-4 grid gap-2">{lists.occasions.slice(0, PAGE_SIZE).map(o => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span>{o.label}</span>{!archived && <button className={secondary} disabled={busy} onClick={() => setOccasion(o)}>Select for task</button>}</li>)}</ul>
      </>}
      {kind === "tasks" && <>
        {admin && !archived && <div className="mt-3 grid gap-2 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15"><p>Select a research unit, published instrument and occasion above to schedule an assessment.</p><p>Unit: {unit?.research_id ?? "Not selected"} {unit && <button type="button" className="underline" onClick={() => setUnit(null)}>Clear</button>}</p><p>Instrument: {instrument ? `${instrument.title} v${instrument.version}` : "Not selected"} {instrument && <button type="button" className="underline" onClick={() => setInstrument(null)}>Clear</button>}</p><p>Occasion: {occasion?.label ?? "Not selected"} {occasion && <button type="button" className="underline" onClick={() => setOccasion(null)}>Clear</button>}</p><div><button className={button} disabled={busy || !unit || !instrument || !occasion} onClick={() => { if (unit && instrument && occasion && canLeaveTask()) void run(async () => { const id = await rpc<string>("collection_schedule_v1", { p_unit_id: unit.id, p_occasion_id: occasion.id, p_instrument_id: instrument.instrument_id, p_version: instrument.version }); await reload("tasks", 0); openTask(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: id })); }, "Collection task scheduled."); }}>Schedule collection task</button></div></div>}
        <ul className="mt-4 grid gap-2">{lists.tasks.slice(0, PAGE_SIZE).map(t => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><span>{t.research_id} · {t.occasion} · {t.title} v{t.instrument_version} · {t.revision ? `Recorded (revision ${t.revision})` : "Not yet recorded"}</span>{task?.id===t.id
          ? <a className={secondary} href="#collection-task" aria-current="true">Current task · Return to response</a>
          : <button className={secondary} disabled={busy} onClick={() => { if (canLeaveTask()) void run(async () => openTask(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: t.id }))); }}>Open task</button>}</li>)}</ul>
        {task && <div id="collection-task" tabIndex={-1} className={`${panel} mt-4 scroll-mt-16`}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{task.research_id} — {task.occasion}: {task.definition.title} v{task.instrument_version}</h3><button className={secondary} disabled={busy} onClick={() => {if(canLeaveTask())setTask(null);}}>Close task</button></div>
          {admin && <div className="mt-3 border-b border-black/10 pb-3 dark:border-white/15"><button className={secondary} disabled={busy} onClick={() => grants === null ? void run(() => reloadGrants(task.id)) : setGrants(null)}>{grants === null ? "Manage task access" : "Close task access"}</button>
            {grants !== null && <div className="mt-3 grid gap-2 text-sm"><p>Grant an existing account access only to this assessment. Analyst-side accounts are excluded. Removing access does not erase previous exposure.</p>
              {!archived && <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { await rpc("collection_grant_task_v1", { p_task_id: task.id, p_email: email.trim() }); setEmail(""); await reloadGrants(task.id); }, "Task access granted."); }}><label className="grid flex-1 gap-1">Personnel account email<input className={field} type="email" required maxLength={320} value={email} onChange={e => setEmail(e.target.value)}/></label><button className={button} disabled={busy}>Grant task access</button></form>}
              {!grants.length && <p>No personnel grants on this page.</p>}
              <ul className="grid gap-2">{grants.slice(0, PAGE_SIZE).map(g => <li key={g.user_id} className="flex flex-wrap items-center justify-between gap-2"><span>{g.email ?? g.user_id}</span><button className={secondary} disabled={busy} onClick={() => void run(async () => { await rpc("collection_revoke_task_v1", { p_task_id: task.id, p_user_id: g.user_id }); await reloadGrants(task.id, grantOffset); }, "Task access revoked.")}>Revoke task access</button></li>)}</ul>
              <div className="flex gap-2"><button className={secondary} disabled={busy || grantOffset === 0} onClick={() => void run(() => reloadGrants(task.id, Math.max(0, grantOffset - PAGE_SIZE)))}>Previous grants</button><button className={secondary} disabled={busy || grants.length <= PAGE_SIZE} onClick={() => void run(() => reloadGrants(task.id, grantOffset + PAGE_SIZE))}>Next grants</button></div>
            </div>}
          </div>}
          <p className="mt-2 text-sm">{task.latest_revision ? `Current response revision ${task.latest_revision}` : "No response recorded"}</p>
          {responseDirty && task.latest_revision > 0 && <p role="status" className="mt-1 text-sm font-medium">Unsaved correction. Revision {task.latest_revision} is still the recorded response.</p>}
          {task.response && <p className="mt-1 text-xs">Recorded at {new Date(task.response.recorded_at).toLocaleString()}{task.response.reason ? ` · Correction: ${task.response.reason}` : ""}</p>}
          <ResponseFields definition={task.definition} answers={answers} onChange={setAnswers} disabled={archived || busy}/>
          {!archived && <>{task.latest_revision > 0 && <label className="mt-3 grid gap-1 text-sm">Reason for correction<textarea className={field} rows={2} disabled={busy} maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>}<button className={`${button} mt-3`} disabled={busy} onClick={() => void run(async () => { validateAnswers(task.definition, answers); if (task.latest_revision && !reason.trim()) throw new Error("Enter a correction reason."); await rpc("collection_record_v1", { p_task_id: task.id, p_expected_revision: task.latest_revision, p_answers: answers, p_reason: task.latest_revision ? reason.trim() : null }); openTask(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: task.id })); await reload("tasks"); }, "Response recorded.")}>{task.latest_revision ? "Record correction" : "Record response"}</button></>}
          {admin && <EnrollmentLink key={`${task.id}:${task.latest_revision}`} studyId={studyId} task={task} archived={archived} busy={busy} unsaved={JSON.stringify(answers)!==JSON.stringify(task.response?.answers ?? {})} rpc={rpc} run={run}/>}
          {admin && task.response && <button type="button" className={`${secondary} mt-3`} disabled={busy} onClick={() => downloadJson(`collection-${task.id}-revision-${task.response!.revision}.json`, task)}>Export recorded response JSON</button>}
          {admin && task.latest_revision > 0 && <div className="mt-3"><button className={secondary} disabled={busy} onClick={() => { setHistory(!history); setRevisionView(null); }}> {history ? "Close history" : "View response history"}</button>{history && <div className="mt-3 grid gap-2"><label className="grid gap-1 text-sm">Revision number<input className={field} type="number" min={1} max={task.latest_revision} value={historyRevision} onChange={e => setHistoryRevision(Number(e.target.value))}/></label><button className={secondary} disabled={busy || !Number.isInteger(historyRevision) || historyRevision < 1 || historyRevision > task.latest_revision} onClick={() => void run(async () => setRevisionView(await rpc<TaskDetail>("collection_get_task_v1", { p_task_id: task.id, p_revision: historyRevision })))}>Load revision</button>{revisionView?.response && <div className={panel}><p className="text-sm">Revision {revisionView.response.revision} · {new Date(revisionView.response.recorded_at).toLocaleString()} · {revisionView.response.reason ?? "Initial entry"}</p><ResponseFields definition={revisionView.definition} answers={revisionView.response.answers} onChange={() => undefined} disabled/><button className={`${secondary} mt-3`} onClick={() => downloadJson(`collection-${task.id}-revision-${revisionView.response!.revision}.json`, revisionView)}>Export revision JSON</button></div>}</div>}</div>}
        </div>}
      </>}
      {!lists[kind].length && <p className="mt-3 text-sm text-black/60 dark:text-white/60">No records on this page.</p>}
      {pager(kind)}
    </section>)}
      </div></div>
    </section>
  </div>;
}
