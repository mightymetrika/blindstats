"use client";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { units } from "@/lib/protocol/phase-duration";
import { button, field, secondary, panel } from "@/components/collection/InstrumentEditor";
import type { UnitSummary } from "@/lib/research-units/model";
import {
  applyData,
  changeData,
  correction,
  difference,
  draftError,
  editDraft,
  errorText,
  initialize,
  ruleText,
  suggestedEnd,
  today,
  type Change,
  type Choice,
  type Draft,
  type Phase,
  type PhaseOverview,
  type HistoryItem,
  type Snapshot,
} from "@/lib/research-units/phases";

export type Job =
  | { kind: "apply"; targets: UnitSummary[]; choices: Choice[] }
  | { kind: "change"; target: UnitSummary; phase: Phase; action: Change };
const small = "text-xs text-black/65 dark:text-white/65";
const actionName = {
  apply: "Plan added",
  plan: "Plan revised",
  actual: "Actual dates recorded",
  remove: "Plan removed",
  restore: "Plan restored",
};
const title = { plan: "Edit plan", actual: "Record actual dates", remove: "Remove plan", restore: "Restore plan" };
function sourceText(c: Choice) {
  return c.source === "protocol"
    ? "Protocol v" + c.source_version + " · entry " + c.position_index
    : "Study phase";
}
function Dates({ draft, update, actual }: { draft: Draft; update: (d: Partial<Draft>) => void; actual: boolean }) {
  const suggestion = actual ? "" : suggestedEnd(draft);
  const label = actual ? "Actual" : "Planned";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["start", "end"] as const).map((k) => (
          <label key={k} className="grid gap-1">
            {label} {k}
            <input
              className={field}
              type="date"
              min="0001-01-01"
              max={actual ? today() : "9999-12-31"}
              value={draft[k]}
              onChange={(e) => update({ [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {actual ? (
        <p className={small}>Use observed UTC dates. Leave unknown ends blank. Corrections require a reason.</p>
      ) : suggestion && suggestion !== draft.end ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={secondary} onClick={() => update({ end: suggestion })}>
            Use {suggestion} as end
          </button>
          <span className={small}>
            Counts the start as day one.{draft.end ? " Check the different end date." : ""}
          </span>
        </div>
      ) : null}
    </>
  );
}
function Fields({
  draft: d,
  update,
  actual = false,
  editing = false,
}: {
  draft: Draft;
  update: (d: Partial<Draft>) => void;
  actual?: boolean;
  editing?: boolean;
}) {
  const issue = draftError(d, actual);
  const warning = difference(d);
  return (
    <div className="grid gap-3 text-sm">
      {!actual && (
        <>
          {!d.choice && (
            <label className="grid gap-1">
              Phase name
              <input
                className={field}
                maxLength={200}
                value={d.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              Planned duration (optional)
              <input
                type="number"
                step="any"
                className={field}
                value={d.duration}
                onChange={(e) => update({ duration: e.target.value })}
              />
            </label>
            <label className="grid gap-1">
              Time unit
              <select
                className={field}
                value={d.unit}
                disabled={
                  (editing && !!d.choice && "time_unit" in d.choice && !!d.choice.time_unit) ||
                  !!d.choice?.rule.unit
                }
                onChange={(e) => update({ unit: e.target.value })}
              >
                <option value="">Unspecified</option>
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
          {!d.choice && d.duration && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={d.reuse} onChange={(e) => update({ reuse: e.target.checked })} />
              Also use this duration as the default for future units
            </label>
          )}
          {!issue && warning && (
            <p className="rounded-lg border border-amber-500/50 p-2" role="status">
              {warning}
            </p>
          )}
        </>
      )}
      <Dates draft={d} update={update} actual={actual} />
      {issue && (
        <p className="text-red-700 dark:text-red-300" role="alert">
          {issue}
        </p>
      )}
    </div>
  );
}
export function PhaseEditor({
  job,
  studyId,
  cancel,
  done,
}: {
  job: Job;
  studyId: string;
  cancel: () => void;
  done: (message: string) => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    job.kind === "change" ? [editDraft(job.phase, job.action)] : job.choices.length ? [] : [initialize(null)],
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const change = job.kind === "change" ? job : null;
  const action = change?.action;
  const actual = action === "actual",
    retiring = action === "remove" || action === "restore";
  const needsReason = retiring || !!(actual && change && correction(change.phase, drafts[0]));
  const unchanged =
    change &&
    !retiring &&
    JSON.stringify(changeData(change.action, drafts[0])) ===
      JSON.stringify(changeData(change.action, editDraft(change.phase, change.action)));
  const total = job.kind === "apply" ? job.targets.length * drafts.length : 1;
  const valid =
    total > 0 &&
    total <= 500 &&
    drafts.length <= 100 &&
    !unchanged &&
    (!needsReason || reason.trim()) &&
    (retiring || drafts.every((d) => !draftError(d, actual)));
  function update(index: number, patch: Partial<Draft>) {
    setDrafts((ds) => ds.map((d, i) => (i === index ? { ...d, ...patch } : d)));
    setError("");
  }
  async function save() {
    if (!valid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const client = createClient();
      if (job.kind === "apply") {
        const { data, error } = await client.rpc("unit_phases_apply_v1", {
          p_study_id: studyId,
          p_units: job.targets.map((u) => u.id),
          p_phases: drafts.map(applyData),
        });
        if (error || !data || data.added + data.kept !== total) throw error;
        done(`Phase plans added: ${data.added}. Existing plans left unchanged: ${data.kept}.`);
      } else {
        const p = job.phase;
        const { data, error } = await client.rpc("unit_phase_change_v1", {
          p_study_id: studyId,
          p_unit_id: job.target.id,
          p_source: p.source,
          p_phase_id: p.phase_id,
          p_revision: p.revision,
          p_action: job.action,
          p_data: changeData(job.action, drafts[0]),
          p_reason: reason.trim() || null,
        });
        if (error || data !== p.revision + 1) throw error;
        done(actionName[job.action] + " for " + job.target.research_id + " · " + p.name + ".");
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className={panel} aria-labelledby="phase-edit-title">
      <h2 className="text-lg font-semibold" id="phase-edit-title">
        {job.kind === "apply" ? "Plan phases" : title[job.action]}
      </h2>
      <p className="mt-1 break-words text-sm">
        {job.kind === "apply"
          ? job.targets.map((t) => t.research_id).join(", ")
          : job.target.research_id + " · " + job.phase.name}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="mt-3 grid min-w-0 gap-4 text-sm">
          {job.kind === "apply" && (
            <>
              <p>
                Choose applicable phases. Existing plans, including removed plans, stay unchanged. Dates apply to
                every selected unit and can be left blank.
              </p>
              <p className={small}>
                Use neutral phase names and dates safe for this workspace. Avoid assignments, outcomes and
                identifying details.
              </p>
              <div className="flex flex-wrap gap-2">
                {job.choices
                  .filter((c) => !drafts.some((d) => same(d.choice, c)))
                  .map((c) => (
                    <button
                      key={c.source + c.phase_id}
                      className={secondary + " text-left"}
                      type="button"
                      onClick={() => setDrafts((ds) => [...ds, initialize(c)])}
                    >
                      + {c.name}
                      <span className={"block " + small}>
                        {sourceText(c)} · {ruleText(c.rule)}
                      </span>
                    </button>
                  ))}
                {job.choices.filter((c) => c.source === "protocol" && !drafts.some((d) => same(d.choice, c)))
                  .length > 1 && (
                  <button
                    type="button"
                    className={secondary}
                    onClick={() =>
                      setDrafts((ds) => [
                        ...ds,
                        ...job.choices
                          .filter((c) => c.source === "protocol" && !ds.some((d) => same(d.choice, c)))
                          .map(initialize),
                      ])
                    }
                  >
                    Add all Protocol phases
                  </button>
                )}
                <button
                  type="button"
                  className={secondary}
                  onClick={() => setDrafts((ds) => [...ds, initialize(null)])}
                >
                  + New Study phase
                </button>
              </div>
            </>
          )}
          {!retiring &&
            drafts.map((d, i) => (
              <fieldset
                key={i}
                className="grid min-w-0 gap-3 rounded-xl border border-black/15 p-3 dark:border-white/20"
              >
                <legend className="px-1 font-medium">{d.choice ? d.name : "New Study phase " + (i + 1)}</legend>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={small}>
                    {d.choice
                      ? sourceText(d.choice) + " · " + ruleText(d.choice.rule)
                      : "Saving adds this reusable phase to the Study. Choose a time unit only if needed."}
                  </span>
                  {!change && (
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))}
                    >
                      Remove from selection
                    </button>
                  )}
                </div>
                <Fields draft={d} actual={actual} editing={!!change} update={(patch) => update(i, patch)} />
              </fieldset>
            ))}
          {retiring && (
            <p>The plan and earlier revisions stay in history. Removing a plan does not record a withdrawal.</p>
          )}
          {change && (
            <label className="grid gap-1">
              Reason {needsReason ? "(required)" : "(optional)"}
              <input
                className={field}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          {total > 500 || drafts.length > 100 ? (
            <p role="alert">Select up to 100 phases and 500 unit–phase pairs at a time.</p>
          ) : null}
          {error && (
            <p role="alert" className="rounded-lg border border-red-500/50 p-2">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button className={button} type="submit" disabled={!valid}>
              {busy
                ? "Saving…"
                : job.kind === "apply"
                  ? `Apply ${drafts.length} phase${drafts.length === 1 ? "" : "s"} to ${job.targets.length} unit${job.targets.length === 1 ? "" : "s"}`
                  : retiring
                    ? title[job.action]
                    : actual
                      ? "Save actual dates"
                      : "Save plan"}
            </button>
            <button type="button" className={secondary} onClick={cancel}>
              Cancel
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
function same(a: Choice | null, b: Choice) {
  return a?.source === b.source && a.phase_id === b.phase_id;
}
function range(start: string | null, end: string | null) {
  if (!start && !end) return "No dates recorded";
  if (!start) return "End " + end;
  return start + (end ? " – " + end : " · No end recorded");
}
function Summary({ row, unit }: { row: Snapshot; unit: string | null }) {
  return (
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div>
        <dt className={small}>Plan</dt>
        <dd>{row.duration == null ? "Duration unspecified" : row.duration + " " + unit?.toLowerCase()}</dd>
        <dd>{range(row.planned_start, row.planned_end)}</dd>
      </div>
      <div>
        <dt className={small}>Actual</dt>
        <dd>{range(row.actual_start, row.actual_end)}</dd>
      </div>
    </dl>
  );
}
function History({ studyId, phase: p }: { studyId: string; phase: Phase }) {
  const [rows, setRows] = useState<HistoryItem[] | null>(null),
    [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  async function load() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const { data, error } = await createClient().rpc("unit_phase_history_v1", {
        p_study_id: studyId,
        p_unit_id: p.unit_id,
        p_source: p.source,
        p_phase_id: p.phase_id,
        p_before: rows?.at(-1)?.revision ?? null,
      });
      if (error || !Array.isArray(data) || !data.length) throw error;
      setRows([...(rows ?? []), ...data]);
      setMore(data.at(-1).revision > 1);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="text-sm">
      {rows && (
        <ol className="grid gap-3 py-2">
          {rows.map((r) => (
            <li key={r.revision} className="border-l-2 border-black/20 pl-3 dark:border-white/25">
              <p className="font-medium">
                Revision {r.revision} · {actionName[r.action]}
              </p>
              <p className={small}>{r.recorded_at.slice(0, 19).replace("T", " ")} UTC</p>
              <Summary row={r} unit={r.time_unit} />
              {r.reason && <p className="break-words">Reason: {r.reason}</p>}
            </li>
          ))}
        </ol>
      )}
      {error && <p role="alert">History unavailable. Refresh and check access.</p>}
      {(!rows || more) && (
        <button type="button" className="underline" disabled={busy} onClick={() => void load()}>
          {busy ? "Loading…" : rows ? "Earlier revisions" : "View history"}
        </button>
      )}
      {rows && (
        <button
          className="ml-2 underline"
          type="button"
          disabled={busy}
          onClick={() => {
            setRows(null);
            setError(false);
          }}
        >
          Hide history
        </button>
      )}
    </div>
  );
}
export function UnitPhases({
  studyId,
  unit,
  phases,
  readOnly,
  disabled,
  begin,
}: {
  studyId: string;
  unit: UnitSummary;
  phases: PhaseOverview;
  readOnly: boolean;
  disabled: boolean;
  begin: (job: Job) => void;
}) {
  return (
    <section className="my-5 grid gap-3" aria-label="Unit phases">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Phases</h3>
        {!readOnly && (
          <button
            type="button"
            className={secondary}
            disabled={disabled}
            onClick={() =>
              begin({
                kind: "apply",
                targets: [unit],
                choices: phases.choices.filter((c) => !phases.entries.some((p) => same(p, c))),
              })
            }
          >
            Plan phases for this unit
          </button>
        )}
      </div>
      {!phases.entries.length && <p className="text-sm">No phase plan recorded.</p>}
      {phases.entries.map((p) => {
        const actions: Change[] = p.removed
          ? ["restore"]
          : p.actual_start
            ? ["plan", "actual"]
            : ["plan", "actual", "remove"];
        const d = editDraft(p, "plan");
        return (
          <article
            key={p.unit_id + p.source + p.phase_id + p.revision}
            className="grid gap-3 rounded-xl border border-black/10 p-4 dark:border-white/15"
          >
            <div>
              <h4 className="break-words font-semibold">
                {p.name}
                {p.removed ? " · Removed plan" : ""}
              </h4>
              <p className={small}>
                {sourceText(p)} · {ruleText(p.rule)} · Revision {p.revision}
              </p>
              {p.source_version && p.source_version !== phases.version ? (
                <p className={small}>A later Protocol version exists. This plan retains its original source.</p>
              ) : null}
            </div>
            <Summary row={p} unit={p.time_unit} />
            {difference(d) && (
              <p className="text-sm">Planned duration differs from the referenced Protocol specification.</p>
            )}
            {suggestedEnd(d) && d.end && d.end !== suggestedEnd(d) && (
              <p className="text-sm">
                The calendar span differs from the planned duration when counting the start as day one.
              </p>
            )}
            {!readOnly && (
              <div className="flex flex-wrap gap-2">
                {actions.map((action) => (
                  <button
                    type="button"
                    key={action}
                    disabled={disabled}
                    className={secondary}
                    onClick={() => begin({ kind: "change", target: unit, phase: p, action })}
                  >
                    {title[action]}
                  </button>
                ))}
              </div>
            )}
            <History studyId={studyId} phase={p} />
          </article>
        );
      })}
    </section>
  );
}
