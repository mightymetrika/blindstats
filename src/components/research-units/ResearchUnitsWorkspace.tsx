"use client";
import { AssessmentSchedule } from "./AssessmentSchedule";
import { PhaseEditor, UnitPhases, type Job } from "./PhasePlanning";
import { phaseFilters, type PhaseFilter, type PhaseOverview } from "@/lib/research-units/phases";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Unit } from "@/lib/collection/model";
import { singleRecommendation, type CollectionProtocolDefaults } from "@/lib/collection/protocol-defaults";
import { UnitRegistrationForm } from "@/components/collection/UnitRegistrationForm";
import { button, field, panel, secondary } from "@/components/collection/InstrumentEditor";
import { UNIT_PAGE_SIZE, progressLabel, unitHref, type Filters, type Overview } from "@/lib/research-units/model";

function registrationError(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "42501") return "Research unit registration is unavailable for this account or Study.";
    if (error.code === "BS001")
      return "The Study sponsor has insufficient collection allowance. Existing records remain readable.";
    if (error.code === "P0001" && "message" in error && typeof error.message === "string") return error.message;
  }
  return "Registration could not be confirmed. Refresh and check the registry before retrying.";
}
export function ResearchUnitsWorkspace({
  studyId,
  archived,
  overview,
  filters,
  recommendations,
}: {
  studyId: string;
  archived: boolean;
  overview: Overview;
  filters: Filters;
  recommendations: CollectionProtocolDefaults | null;
}) {
  const router = useRouter();
  const defaultType = singleRecommendation(recommendations?.unitTypes);
  const [researchId, setResearchId] = useState("");
  const [unitType, setUnitType] = useState(defaultType);
  const [parent, setParent] = useState<Unit | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const registrationRef = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false),
    locked = useRef(false);
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const base = `/studies/${studyId}/research-units`;
  const href = (changes: Partial<Filters>) => unitHref(studyId, filters, changes);
  const selected = overview.selected;
  const phases = overview.phases;
  const [targets, setTargets] = useState<Overview["units"]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [returnUnit, setReturnUnit] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLDivElement>(null);
  const selectedPhase = phases?.catalog?.find((entry) => entry.key === filters.focus);
  const phaseLabel = (entry: NonNullable<PhaseOverview["catalog"]>[number]) =>
    entry.name + " · " + (entry.version ? "Protocol v" + entry.version + " entry " + entry.position : "Study phase");
  const phaseEnabled = !!phases && !archived;
  const [scheduling, setScheduling] = useState(false);
  // Only the server overview supplies counts. Suppress stale activity until
  // the Study total includes the new tasks confirmed by the atomic save.
  const [pendingTasks, setPendingTasks] = useState<{ minimum: number; units: string[] } | null>(null);
  const updating = pendingTasks && overview.totals.scheduled < pendingTasks.minimum ? pendingTasks : null;
  const activity = (unit: Overview["units"][number]) =>
    updating?.units.includes(unit.id) ? "Updating assessment activity…" : progressLabel(unit);
  const canSelect = phaseEnabled && !job && !scheduling;
  const chosen = (id: string) => targets.some((t) => t.id === id);
  const extra = overview.units.filter((t) => !chosen(t.id));
  const allOnPage = extra.length === 0;
  function begin(next: Job) {
    setNotice("");
    setReturnUnit(next.kind === "change" ? next.target.id : next.targets.length === 1 ? next.targets[0].id : null);
    setJob(next);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.scrollIntoView?.({ block: "start" });
    });
  }
  function done(text: string) {
    if (job?.kind === "apply" && job.targets === targets) setTargets([]);
    setJob(null);
    setNotice(text);
    router.refresh();
    requestAnimationFrame(() => editor.current?.scrollIntoView?.({ block: "start" }));
  }
  async function register() {
    if (locked.current || archived) return;
    locked.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await createClient().rpc("collection_register_unit_v1", {
        p_study_id: studyId,
        p_research_id: researchId.trim(),
        p_unit_type: unitType.trim(),
        p_parent_id: parent?.id ?? null,
      });
      if (result.error || !result.data) throw result.error ?? new Error("Missing registration result");
      setResearchId("");
      setUnitType(defaultType);
      setParent(null);
      setRegistrationOpen(false);
      setMessage("Research unit registered (or already registered with the same attributes).");
      router.push(
        `${href({ q: "", progress: "all", parent: undefined, phase: undefined, type: undefined, focus: undefined, offset: 0, unit: String(result.data), taskOffset: 0 })}#unit-overview`,
      );
      router.refresh();
    } catch (e) {
      setError(registrationError(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="mt-6 grid grid-cols-1 gap-6">
      <section className={panel}>
        <p className="text-sm">
          Synthetic research data only. Use pseudonymous IDs; do not enter real participant information. Hosted
          research unit records share Collection&apos;s access and managed-storage protections.{" "}
          {archived
            ? "This Study is archived; records are read-only."
            : "Units registered here are also available in Data collection."}
        </p>
        <Link className="mt-2 inline-block text-sm underline" href={`/studies/${studyId}/collection`}>
          Open data collection
        </Link>
        {phases && !job && <a className="ml-4 mt-2 inline-block text-sm underline" href="#assessment-scheduling">Assessment scheduling and reports</a>}
      </section>
      <section aria-label="Study collection activity" className="grid gap-3 sm:grid-cols-3">
        {[
          ["Registered units", overview.totals.units],
          ["Collection tasks", updating ? "Updating…" : overview.totals.scheduled],
          ["Responses recorded", overview.totals.recorded],
        ].map(([label, value]) => (
          <div key={label} className={panel}>
            <p className="text-sm text-black/60 dark:text-white/60">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
        <p className="text-xs text-black/60 dark:text-white/60 sm:col-span-3">
          Study-wide totals, including all unit types. One recorded response per assessment, regardless of
          corrections. These counts do not establish participation, eligibility, missing assessments or study
          completion.
        </p>
      </section>
      {phases && (
        <section aria-label="Study phase activity" className={panel}>
          <h2 className="text-lg font-semibold">Phase activity</h2>
          <p className="mt-1 text-xs text-black/65 dark:text-white/65">
            Study creator only · Unit counts can overlap. A recorded start without an end does not establish
            current participation.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {(
              [
                ["planned", "With plans", phases.withPlans],
                ["open", "Start without end", phases.withOpen],
                ["ended", "With a recorded end", phases.withEnds],
              ] as const
            ).map(([filter, label, count]) => (
              <Link
                key={filter}
                className="rounded-xl bg-black/[.035] p-3 text-sm hover:underline dark:bg-white/5"
                href={
                  unitHref(studyId, {
                    q: "",
                    progress: "all",
                    offset: 0,
                    taskOffset: 0,
                    unit: null,
                    phase: filter,
                  }) + "#registry"
                }
              >
                {label}
                <span className="mt-1 block text-xl font-semibold tabular-nums">
                  {count} <span className="text-sm font-normal">/ {overview.totals.units} units</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <div aria-live="polite" className={message || error || busy ? "text-sm" : "sr-only"}>
        <p role="status">{busy ? "Registering…" : message}</p>
        {error && (
          <p role="alert" className="border border-red-500/40 p-2">
            {error}
          </p>
        )}
      </div>
      {!archived && (
        <section ref={registrationRef} className={panel}>
          <button
            type="button"
            className="flex w-full items-center justify-between text-left font-semibold"
            aria-expanded={registrationOpen}
            onClick={() => setRegistrationOpen((x) => !x)}
          >
            Register research unit<span aria-hidden="true">{registrationOpen ? "▾" : "▸"}</span>
          </button>
          {registrationOpen && (
            <UnitRegistrationForm
              researchId={researchId}
              unitType={unitType}
              parent={parent}
              busy={busy}
              recommendations={recommendations}
              onResearchId={setResearchId}
              onUnitType={setUnitType}
              onClearParent={() => setParent(null)}
              onRegister={() => void register()}
            />
          )}
        </section>
      )}
      {phaseEnabled && (
        <div ref={editor} className={!job && !notice ? "hidden" : "scroll-mt-4"} tabIndex={-1}>
          {notice && (
            <p role="status" className={panel}>
              {notice}
            </p>
          )}
          {notice && returnUnit && (
            <Link
              className="mt-2 inline-block text-sm underline"
              href={href({ unit: returnUnit, taskOffset: 0 }) + "#unit-overview"}
            >
              View saved unit
            </Link>
          )}
          {job && <PhaseEditor studyId={studyId} job={job} cancel={() => setJob(null)} done={done} />}
        </div>
      )}
      <section id="registry" className={panel + " min-w-0 scroll-mt-4"}>
        <h2 className="text-lg font-semibold">Unit registry</h2>
        <form
          key={JSON.stringify(filters)}
          action={base}
          method="get"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            const data = new FormData(e.currentTarget);
            const query = String(data.get("q") ?? "").trim();
            const progress = String(data.get("progress") ?? "all") as Filters["progress"];
            router.push(
              href({
                q: query,
                progress,
                focus: phases ? String(data.get("focus") ?? "") : undefined,
                phase: phases ? (String(data.get("phase")) as PhaseFilter) : undefined,
                type: phases ? String(data.get("type")) : undefined,
                offset: 0,
                unit: null,
                taskOffset: 0,
              }),
            );
          }}
          className={phases ? "mt-3 grid items-end gap-3 md:grid-cols-2 lg:grid-cols-3" : "mt-3 flex flex-wrap items-end gap-2"}
        >
          <label className={phases ? "grid min-w-0 gap-1 text-sm" : "grid flex-1 gap-1 text-sm"}>
            Search ID or unit type
            <input className={field} name="q" defaultValue={filters.q} maxLength={128} />
          </label>
          <label className={phases ? "grid min-w-0 gap-1 text-sm" : "grid gap-1 text-sm"}>
            Assessment activity
            <select className={field} name="progress" defaultValue={filters.progress}>
              <option value="all">All units</option>
              <option value="unscheduled">No collection tasks</option>
              <option value="unrecorded">Has unrecorded assessments</option>
              <option value="recorded">All tasks have responses</option>
            </select>
          </label>
          {phases && (
            <>
              <label className="grid min-w-0 gap-1 text-sm">
                Saved phase for comparison
                <select className={field} name="focus" defaultValue={filters.focus ?? ""}>
                  <option value="">All phases</option>
                  {filters.focus && !phases.catalog?.some((c) => c.key === filters.focus) && (
                    <option value={filters.focus}>Unavailable phase</option>
                  )}
                  {phases.catalog?.map((c) => (
                    <option key={c.key} value={c.key}>
                      {phaseLabel(c)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">
                Phase activity
                <select className={field} name="phase" defaultValue={filters.phase ?? "all"}>
                  {Object.entries(phaseFilters).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">
                Exact unit type
                <input className={field} name="type" list="phase-unit-types" defaultValue={filters.type ?? ""} />
              </label>
              <datalist id="phase-unit-types">
                {phases.types.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </>
          )}
          <div className={phases ? "flex flex-wrap items-center gap-2" : "contents"}>
            <button className={button}>Search</button>
            <Link className={secondary} href={base}>
              Clear filters
            </Link>
          </div>
        </form>
        {phases && (
          <p className="mt-2 text-xs">Phase comparison changes the registry view only. Scheduling uses the timing you choose for the selected units.</p>
        )}
        {phases && filters.focus && (
          <div className="mt-4 border-t border-black/10 pt-3 dark:border-white/15">
            <p className="text-sm font-semibold [overflow-wrap:anywhere]">
              Comparing {selectedPhase ? phaseLabel(selectedPhase) : "unavailable phase"}
            </p>
            <p className="mt-1 text-xs">Phase activity and the Phases column use this selection. Summary counts remain Study-wide.</p>
          </div>
        )}
        {phases && filters.parent && (
          <p className="mt-3 text-sm">
            Direct children of {phases.parentName ?? "unavailable parent"} ·{" "}
            <Link className="underline" href={href({ parent: undefined, offset: 0 })}>
              Clear parent
            </Link>
          </p>
        )}
        {phaseEnabled && (
          <div className="my-3 flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              className={button}
              disabled={!canSelect || !targets.length}
              onClick={() => begin({ kind: "apply", targets, choices: phases.choices })}
            >
              Plan phases ({targets.length})
            </button>
            {!!targets.length && (
              <button className={secondary} type="button" disabled={!canSelect} onClick={() => setTargets([])}>
                Clear selection
              </button>
            )}
            <span className="text-xs">Select up to 50 units across pages.</span>
            {!!targets.length && (
              <div className="flex w-full flex-wrap gap-1">
                {targets.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    aria-label={"Deselect " + t.research_id}
                    disabled={!canSelect}
                    className="break-all rounded-md bg-black/5 px-2 py-1 text-xs dark:bg-white/10"
                    onClick={() => setTargets((xs) => xs.filter((x) => x.id !== t.id))}
                  >
                    {t.research_id} ×
                  </button>
                ))}
              </div>
            )}
            {job && (
              <button type="button" className="underline" onClick={() => editor.current?.focus()}>
                Return to phase editor
              </button>
            )}
          </div>
        )}
        {phases && !job && (
          <div id="assessment-scheduling" className="scroll-mt-16"><AssessmentSchedule
            key={studyId}
            studyId={studyId}
            units={targets.map((t) => t.id)}
            archived={archived}
            setOpen={setScheduling}
            refresh={(created) => {
              if (created?.length) {
                setPendingTasks({
                  minimum: (updating?.minimum ?? overview.totals.scheduled) + created.length,
                  units: [...(updating?.units ?? []), ...created],
                });
              }
              router.refresh();
            }}
          /></div>
        )}
        <p className="mt-3 text-sm">
          {overview.matched} matching units · {overview.totals.units} registered
        </p>
        {!overview.units.length && (
          <p className="mt-3 text-sm">
            {overview.matched ? "No units on this page." : "No matching research units."}
          </p>
        )}
        {!!overview.units.length && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-black/10 dark:border-white/15">
                  {phaseEnabled && (
                    <th className="p-2" scope="col">
                      <input
                        aria-label="Select all units on this page"
                        type="checkbox"
                        checked={allOnPage}
                        disabled={!canSelect || targets.length + extra.length > 50}
                        onChange={() =>
                          setTargets(
                            allOnPage
                              ? targets.filter((t) => !overview.units.some((u) => u.id === t.id))
                              : [...targets, ...extra],
                          )
                        }
                      />
                    </th>
                  )}
                  <th scope="col" className="p-2">
                    Research ID
                  </th>
                  <th scope="col" className="p-2">
                    Unit type
                  </th>
                  <th scope="col" className="p-2">
                    Parent
                  </th>
                  <th scope="col" className="p-2">
                    Assessment activity
                  </th>
                  {phases && (
                    <th scope="col" className="p-2">
                      Phases
                    </th>
                  )}
                  {!archived && (
                    <th scope="col" className="p-2">
                      Registration
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {overview.units.map((u) => (
                  <tr key={u.id} className="border-b border-black/10 dark:border-white/15">
                    {phaseEnabled && (
                      <td className="p-2">
                        <input
                          type="checkbox"
                          aria-label={"Select " + u.research_id}
                          checked={chosen(u.id)}
                          disabled={!canSelect || (!chosen(u.id) && targets.length >= 50)}
                          onChange={() =>
                            setTargets(chosen(u.id) ? targets.filter((t) => t.id !== u.id) : [...targets, u])
                          }
                        />
                      </td>
                    )}
                    <td className="break-all p-2">
                      <Link
                        className="font-medium underline underline-offset-2"
                        href={`${href({ unit: u.id, taskOffset: 0 })}#unit-overview`}
                      >
                        {u.research_id}
                      </Link>
                    </td>
                    <td className="p-2">{u.unit_type}</td>
                    <td className="break-all p-2">
                      {u.parent_id ? (
                        <Link
                          className="underline"
                          href={`${href({ unit: u.parent_id, taskOffset: 0 })}#unit-overview`}
                        >
                          {u.parent_research_id}
                        </Link>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td className="p-2">{activity(u)}</td>
                    {phases && (
                      <td className="min-w-32 p-2">
                        {u.focus ? (
                          <div className="text-xs space-y-1">
                            <p>
                              Plan ·{" "}
                              {u.focus.duration != null
                                ? u.focus.duration + " " + u.focus.unit?.toLowerCase()
                                : "Duration unspecified"}
                            </p>
                            <p>
                              {u.focus.start ?? "—"} to {u.focus.end ?? "—"}
                            </p>
                            <p>
                              Actual · {u.focus.actualStart ?? "—"} to {u.focus.actualEnd ?? "—"}
                            </p>
                          </div>
                        ) : u.plans ? (
                          <>
                            <p>
                              {u.plans} planned · {u.ended} ended
                            </p>
                            {!!u.open_count && (
                              <p className="mt-1 break-words text-xs">Start only: {u.open_names?.join(", ")}</p>
                            )}
                          </>
                        ) : (
                          "None"
                        )}
                      </td>
                    )}
                    {!archived && (
                      <td className="p-2">
                        <button
                          type="button"
                          className={secondary}
                          disabled={busy}
                          onClick={() => {
                            setParent(u);
                            setRegistrationOpen(true);
                            registrationRef.current?.scrollIntoView?.({ block: "start" });
                          }}
                        >
                          Use as parent
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {filters.offset > 0 && (
            <Link className={secondary} href={href({ offset: Math.max(0, filters.offset - UNIT_PAGE_SIZE) })}>
              Previous units
            </Link>
          )}
          <span>Page {Math.floor(filters.offset / UNIT_PAGE_SIZE) + 1}</span>
          {filters.offset + UNIT_PAGE_SIZE < overview.matched && (
            <Link className={secondary} href={href({ offset: filters.offset + UNIT_PAGE_SIZE })}>
              Next units
            </Link>
          )}
          <button className={secondary} onClick={() => router.refresh()}>
            Refresh
          </button>
        </div>
      </section>
      {filters.unit && (
        <section id="unit-overview" className={`${panel} scroll-mt-4`}>
          {selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="break-all text-lg font-semibold">{selected.research_id}</h2>
                <Link className={secondary} href={href({ unit: null, taskOffset: 0 })}>
                  Close unit
                </Link>
              </div>
              <p className="mt-2 text-sm">
                {selected.unit_type} · Parent:{" "}
                {selected.parent_id ? (
                  <Link className="underline" href={href({ unit: selected.parent_id, taskOffset: 0 })}>
                    {selected.parent_research_id}
                  </Link>
                ) : (
                  "None"
                )}
              </p>
              <p className="mt-1 text-sm">
                Registered <time dateTime={selected.created_at}>{selected.created_at.slice(0, 10)} (UTC)</time>
              </p>
              {phases && (
                <>
                  <Link
                    className="mt-2 inline-block text-sm underline"
                    href={
                      unitHref(studyId, {
                        q: "",
                        progress: "all",
                        parent: selected.id,
                        offset: 0,
                        unit: null,
                        taskOffset: 0,
                      }) + "#registry"
                    }
                  >
                    View direct children
                  </Link>
                  <UnitPhases
                    studyId={studyId}
                    unit={selected}
                    phases={phases}
                    readOnly={archived}
                    disabled={!!job || scheduling}
                    begin={begin}
                  />
                </>
              )}
              <h3 className="mt-4 font-medium">Collection activity</h3>
              {!archived && <Link className={`${secondary} mt-2 inline-block`} href={`/studies/${studyId}/collection?unit=${selected.id}#task-builder`} target="_blank" rel="noopener noreferrer">Schedule or find a task for this unit (new tab)</Link>}
              {phases && !job && <div className="mt-2 flex flex-wrap gap-2">
                {!archived && <button className={secondary} disabled={!canSelect || (!chosen(selected.id) && targets.length>=50)} onClick={() => {
                  setTargets(previous => previous.some(t=>t.id===selected.id) ? previous : [...previous, selected]);
                  requestAnimationFrame(()=>document.getElementById("assessment-scheduling")?.scrollIntoView?.({block:"start"}));
                }}>Add {selected.research_id} to planning selection</button>}
                <a className={secondary} href="#assessment-scheduling">Go to reports without changing selection</a>
              </div>}
              <p className="mt-1 text-sm">{activity(selected)}</p>
              <p className="mt-1 text-xs text-black/60 dark:text-white/60">
                Task creation dates are not assessment dates. Recorded responses may contain explicit missing
                values.
              </p>
              <ul className="mt-3 grid gap-2">
                {overview.tasks.map((t) => (
                  <li
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"
                  >
                    <div>
                      <p>
                        {t.occasion} · {t.title} v{t.instrument_version}
                      </p>
                      <p className="text-xs text-black/60 dark:text-white/60">
                        {t.revision ? `Response recorded (revision ${t.revision})` : "No response recorded"}
                      </p>
                    </div>
                    <Link
                      className={secondary}
                      href={`/studies/${studyId}/collection?task=${t.id}#collection-task`}
                    >
                      Open task
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                {filters.taskOffset > 0 && (
                  <Link
                    className={secondary}
                    href={`${href({ taskOffset: Math.max(0, filters.taskOffset - UNIT_PAGE_SIZE) })}#unit-overview`}
                  >
                    Previous assessments
                  </Link>
                )}
                {filters.taskOffset + UNIT_PAGE_SIZE < selected.scheduled_count && (
                  <Link
                    className={secondary}
                    href={`${href({ taskOffset: filters.taskOffset + UNIT_PAGE_SIZE })}#unit-overview`}
                  >
                    Next assessments
                  </Link>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm">Research unit not found in this Study.</p>
          )}
        </section>
      )}
    </div>
  );
}
