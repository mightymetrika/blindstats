"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  button,
  field,
  panel,
  secondary,
} from "@/components/collection/InstrumentEditor";
import {
  applicable,
  differs,
  extract,
  progress,
  ruleLabel,
  status,
  type Options,
  type Preview,
  type Report,
  type Revision,
  type Task,
} from "@/lib/research-units/assessments";

type Props = {
  studyId: string;
  units: string[];
  archived: boolean;
  setOpen: (open: boolean) => void;
  refresh: (createdUnits?: string[]) => void;
};
const group = "flex flex-wrap items-center gap-2";
const label = "grid min-w-0 gap-1";
const displayStatus = (value: string) => value === "No schedule" ? "No saved target" : value;
const modes = [
  "All",
  "Past target",
  "Due today",
  "Upcoming",
  "Awaiting date",
  "No schedule",
  "Recorded",
  "Check dates",
];
function download(data: ReturnType<typeof extract>) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.href = url;
  a.download = "assessment-progress-" + data.asOfUTC + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function AssessmentSchedule({
  studyId,
  units,
  archived,
  setOpen,
  refresh,
}: Props) {
  const [options, setOptions] = useState<Options>();
  const [review, setReview] = useState<Preview>();
  const [report, setReport] = useState<Report>();
  const [scope, setScope] = useState<string[] | null>(null);
  const [occasion, choose] = useState("");
  const [instrument, pick] = useState("");
  const [ruleId, setRule] = useState("");
  const [fixed, setFixed] = useState("");
  const [filter, select] = useState("All");
  const [query, search] = useState("");
  const [task, edit] = useState<Task>();
  const [history, setHistory] = useState<Revision[]>([]);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [notice, say] = useState("");
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const collection = "/studies/" + studyId + "/collection";
  const rule = options?.rules.find((r) => r.id === ruleId);
  const version = options?.instruments.find(
    (i) => i.id + ":" + i.version === instrument,
  );
  const visible = report ? progress(report, filter, query) : [];
  const changes = review?.rows.filter((r) => applicable(r.action)) ?? [];
  const active = !!options || !!report;
  async function rpc<T>(
    action: string,
    args: Record<string, unknown> = {},
  ): Promise<T> {
    const { data, error } = await createClient().rpc(
      "assessment_" + action + "_v1",
      { p_study_id: studyId, ...args },
    );
    if (error || data === null) throw error;
    return data as T;
  }
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    warn("");
    say("");
    try {
      await fn();
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      if (code === "42501") {
        close();
        refresh();
      }
      warn(
        code === "42501"
          ? "Assessment planning access is unavailable."
          : code === "54000"
            ? "Over 1,000 tasks. Select fewer units for this report."
            : code === "40001"
              ? "Records changed. Close and reopen to review current dates."
              : code === "BS001"
                ? "Insufficient Collection allowance."
                : "Could not confirm this action. Check the report before retrying any save.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function close() {
    setOptions(undefined);
    setReview(undefined);
    setReport(undefined);
    setOpen(false);
    edit(undefined);
    choose("");
    pick("");
    setRule("");
    setFixed("");
    setHistory([]);
    search("");
    select("All");
    warn("");
    say("");
  }
  async function openReport(ids: string[] | null) {
    const next = await rpc<Report>("report", { p_units: ids });
    setReport(next);
    setScope(ids);
    setOpen(true);
    edit(undefined);
    setHistory([]);
  }
  function historyPage(t: Task, before: number | null = null) {
    return run(async () => {
      const page = await rpc<Revision[]>("history", {
        p_task: t.task,
        p_before: before,
      });
      if (before === null) {
        edit(t);
        setDate(t.due ?? "");
        setReason("");
        setHistory(page);
      } else setHistory([...history, ...page]);
    });
  }
  return (
    <fieldset
      disabled={busy}
      className="my-3 w-full min-w-0 max-w-full space-y-3 text-sm [overflow-wrap:anywhere]"
      aria-label="Assessment scheduling"
    >
      {!active && (
        <div className={group}>
          {!archived && (
            <button
              type="button"
              className={secondary}
              disabled={!units.length}
              onClick={() =>
                run(async () => {
                  setOptions(await rpc<Options>("options"));
                  setScope(units);
                  setOpen(true);
                })
              }
            >
              Schedule assessments ({units.length})
            </button>
          )}
          <button
            type="button"
            className={secondary}
            onClick={() => run(() => openReport(units.length ? units : null))}
          >
            Assessment report{" "}
            {units.length ? "(" + units.length + " selected)" : "(Study)"}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {(notice || busy) && <p role="status">{busy ? "Working…" : notice}</p>}
      {active && (
        <section className={panel + " min-w-0 space-y-3 max-sm:p-3"}>
          <div className={group}>
            <h3 className="mr-auto text-base font-semibold">
              {options ? "Schedule assessments" : "Assessment report"} ·{" "}
              {scope ? scope.length + " selected" : "Whole Study"}
            </h3>
            <button type="button" className={secondary} onClick={close}>
              Close
            </button>
          </div>
          {options && (
            <>
              <p>
                Targets are private to the eligible Study creator. New tasks
                appear in Collection under its usual permissions. Check whether
                their names or timing could reveal allocation before saving.
              </p>
              {!options.occasions.length || !options.instruments.length ? (
                <Link href={collection} className="underline">
                  Create an occasion and publish an instrument in Collection
                  first
                </Link>
              ) : review ? (
                <>
                  <p className="font-medium">
                    {review.occasion} · {review.instrument} v
                    {review.spec.version} · {rule ? ruleLabel(rule) : fixed}
                  </p>
                  <p>
                    {changes.length} to schedule ·{" "}
                    {changes.filter((r) => !r.date).length} awaiting a date ·{" "}
                    {review.rows.length - changes.length} unchanged
                  </p>
                  {review.rows.map((r) => (
                    <div
                      key={r.unit}
                      className="grid gap-1 border-t border-current/15 py-2 sm:grid-cols-3"
                    >
                      <b>{r.name}</b>
                      <span>{r.action}</span>
                      <span>
                        {applicable(r.action)
                          ? (r.date ?? "Awaiting phase date")
                          : "Unchanged"}
                      </span>
                    </div>
                  ))}
                  <div className={group}>
                    <button
                      type="button"
                      className={button}
                      disabled={!changes.length}
                      onClick={() =>
                        run(async () => {
                          const n = await rpc<number>("apply", {
                            p_units: scope,
                            p_review: review,
                          });
                          const created = changes.filter((row) => row.action === "New task");
                          const dated = changes.filter((row) => row.date !== null).length;
                          close();
                          say(
                            n === changes.length
                              ? `${n} ${n === 1 ? "assessment" : "assessments"} saved · ${dated} dated · ${n - dated} awaiting a date`
                              : "Schedule count changed. Check the report before making further changes.",
                          );
                          refresh(n === changes.length ? created.map((row) => row.unit) : undefined);
                        })
                      }
                    >
                      Save schedule ({changes.length})
                    </button>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => setReview(undefined)}
                    >
                      Back to choices
                    </button>
                  </div>
                </>
              ) : (
                <form
                  className="grid gap-3 sm:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!version) return;
                    void run(async () =>
                      setReview(
                        await rpc<Preview>("preview", {
                          p_units: scope,
                          p_spec: {
                            occasion,
                            instrument: version.id,
                            version: version.version,
                            date: rule ? null : fixed,
                            rule: rule?.id ?? null,
                            protocol: rule?.version ?? null,
                          },
                        }),
                      ),
                    );
                  }}
                >
                  <label className={label}>
                    Collection occasion
                    <select
                      className={field}
                      required
                      value={occasion}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="">Choose occasion</option>
                      {options.occasions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={label}>
                    Published instrument
                    <select
                      className={field}
                      required
                      value={instrument}
                      onChange={(e) => pick(e.target.value)}
                    >
                      <option value="">Choose version</option>
                      {options.instruments.map((i) => (
                        <option
                          key={i.id + ":" + i.version}
                          value={i.id + ":" + i.version}
                        >
                          {i.title} v{i.version} · {i.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={label}>
                    Timing
                    <select
                      className={field}
                      value={ruleId}
                      onChange={(e) => setRule(e.target.value)}
                    >
                      <option value="">Specific date</option>
                      {options.rules.map((r) => (
                        <option key={r.id} value={r.id}>
                          {ruleLabel(r)} · {r.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {rule ? (
                    <p>
                      {ruleLabel(rule)}. Only units with this phase version
                      qualify. A missing anchor leaves the target open.
                    </p>
                  ) : (
                    <label className={label}>
                      Target date
                      <input
                        className={field}
                        required
                        type="date"
                        value={fixed}
                        onChange={(e) => setFixed(e.target.value)}
                      />
                    </label>
                  )}
                  <div>
                    <button className={button}>Preview schedule</button>
                  </div>
                </form>
              )}
            </>
          )}
          {report && !task && (
            <>
              <p>
                <strong>Showing {visible.length} of {report.rows.length} {report.rows.length === 1 ? "task" : "tasks"}</strong>
                {" "}· As of {report.today} UTC. Recorded means a
                response exists. Targets and recording times do not establish when an assessment occurred. A past target alone does not establish
                missingness or withdrawal.
              </p>
              <label className={label + " sm:hidden"}>
                Task filter
                <select
                  className={field}
                  value={filter}
                  onChange={(e) => select(e.target.value)}
                >
                  {modes.map((m) => (
                    <option key={m} value={m}>
                      {displayStatus(m)} ({progress(report, m, query).length})
                    </option>
                  ))}
                </select>
              </label>
              <div className="hidden flex-wrap items-center gap-2 sm:flex">
                {modes.map((m) => (
                  <button
                    type="button"
                    key={m}
                    aria-pressed={filter === m}
                    className={filter === m ? button : secondary}
                    onClick={() => select(m)}
                  >
                    {displayStatus(m)} ({progress(report, m, query).length})
                  </button>
                ))}
              </div>
              <p>
                Check dates can overlap other statuses, including Past target.
                A changed suggestion or unavailable phase leaves the saved target unchanged.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                <label className={label + " grow"}>
                  Find ID, occasion or instrument
                  <input
                    className={field}
                    type="search"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => run(() => openReport(scope))}
                >
                  Refresh report
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={!visible.length}
                  onClick={() =>
                    run(async () => {
                      const next = await rpc<Report>("report", {
                        p_units: scope,
                      });
                      if (JSON.stringify(next) !== JSON.stringify(report)) {
                        setReport(next);
                        say(
                          "Report changed. Review the updated tasks before downloading.",
                        );
                        return;
                      }
                      download(extract(next, filter, query));
                    })
                  }
                >
                  Download JSON ({visible.length} shown)
                </button>
              </div>
              {!visible.length && <p>No matching tasks.</p>}
              {visible.map((t) => (
                <div
                  key={t.task}
                  className="grid gap-2 border-t border-current/15 py-3 lg:grid-cols-3"
                >
                  <div>
                    <b>{t.name}</b> · {t.occasion}
                    <p>
                      {t.instrument} v{t.version}
                    </p>
                  </div>
                  <div>
                    <b>{displayStatus(status(t, report.today))}</b>
                    <p>Saved target: {t.due ?? "Unset"}</p>
                    {differs(t) && (
                      <>
                        <p className="mt-1 font-medium">Check date</p>
                        <p>Suggested target: {t.basis?.suggestion ?? "Unavailable"}</p>
                      </>
                    )}
                  </div>
                  <div className={group}>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => historyPage(t)}
                    >
                      Dates &amp; history
                    </button>
                    <Link
                      className="underline"
                      href={collection + "?task=" + t.task + "#collection-task"}
                    >
                      Collection task
                    </Link>
                  </div>
                </div>
              ))}
            </>
          )}
          {task && (
            <>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  edit(undefined);
                  warn("");
                }}
              >
                Back to report
              </button>
              <h4 className="font-semibold">
                {task.name} · {task.occasion} · {task.instrument} v
                {task.version}
              </h4>
              <p>
                Original target {task.original ?? "unset"} · Saved target{" "}
                {task.due ?? "unset"}
              </p>
              {task.basis && (
                <p>
                  {ruleLabel(task.basis.rule)} · Current suggestion{" "}
                  {task.basis.suggestion ?? "unavailable"}
                </p>
              )}
              {!archived && !task.recorded && (
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await rpc("revise", {
                        p_task: task.task,
                        p_revision: task.revision,
                        p_date: date,
                        p_reason: reason,
                        p_basis: task.basis,
                      });
                      refresh();
                      try {
                        await openReport(scope);
                        say("Target saved. Report refreshed.");
                      } catch {
                        close();
                        say(
                          "Target saved. Reopen the report to refresh dates.",
                        );
                      }
                    });
                  }}
                >
                  <div className={group}>
                    <label className={label}>
                      New target
                      <input
                        required
                        type="date"
                        className={field}
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </label>
                    {task.basis?.suggestion && (
                      <button
                        type="button"
                        className={secondary}
                        onClick={() => setDate(task.basis!.suggestion!)}
                      >
                        Use suggested date
                      </button>
                    )}
                  </div>
                  <label className={label}>
                    Reason for date
                    <input
                      className={field}
                      required
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <div>
                    <button
                      disabled={!date || date === task.due || !reason.trim()}
                      className={button}
                    >
                      Save target
                    </button>
                  </div>
                </form>
              )}
              <h4 className="font-semibold">Date history</h4>
              {!history.length && <p>No date revisions.</p>}
              {history.map((h) => (
                <div
                  key={h.revision}
                  className="border-t border-current/15 py-2"
                >
                  <b>
                    Revision {h.revision} · {h.due ?? "No target"}
                  </b>{" "}
                  · {h.recorded_at}
                  <p>{h.reason ?? "Initial schedule"}</p>
                  {h.basis && (
                    <p>
                      {ruleLabel(h.basis.rule)} · Phase revision{" "}
                      {h.basis.phaseRevision} · Anchor{" "}
                      {h.basis.anchorDate ?? "unset"} · Suggested{" "}
                      {h.basis.suggestion ?? "unset"}
                    </p>
                  )}
                </div>
              ))}
              {(history.at(-1)?.revision ?? 0) > 1 && (
                <button
                  type="button"
                  className={secondary}
                  onClick={() => historyPage(task, history.at(-1)!.revision)}
                >
                  Older dates
                </button>
              )}
            </>
          )}
        </section>
      )}
    </fieldset>
  );
}
