"use client";
import { useState } from "react";
import Link from "next/link";
import { type EnrollmentStatus } from "@/lib/collection/assignment";
import type { TaskDetail } from "@/lib/collection/model";
import { button, field, secondary } from "./InstrumentEditor";

type Rpc = <T>(name: string, args: Record<string, unknown>) => Promise<T>;
type Run = (work: () => Promise<void>, success?: string) => Promise<boolean>;
export function EnrollmentLink({ studyId, task, archived, busy, unsaved, rpc, run }: { studyId: string; task: TaskDetail; archived: boolean; busy: boolean; unsaved: boolean; rpc: Rpc; run: Run }) {
  const [status, setStatus] = useState<EnrollmentStatus | null>(null);
  const [decision, setDecision] = useState<"" | "eligible" | "ineligible">("");
  const [stratum, setStratum] = useState("");
  const [note, setNote] = useState("");
  async function refresh() {
    const next = await rpc<EnrollmentStatus>("collection_assignment_status_v1", { p_task_id: task.id });
    setStatus(next); setDecision(""); setStratum(""); setNote("");
  }
  const latest = status?.mode === "linked" ? status.history[0] : undefined;
  const assigned = status?.mode === "linked" && status.history.some(d => d.assignment_id);
  return <div className="mt-3 border-t border-black/10 pt-3 dark:border-white/15">
    <button className={secondary} disabled={busy} onClick={() => status ? setStatus(null) : void run(refresh)}>{status ? "Close enrollment linkage" : "Enrollment linkage"}</button>
    {status && <div className="mt-3 grid gap-2 text-sm">
      <p>Optional: link enrollment to random assignment. Ordinary data collection does not require this.</p>
      {status.mode === "no_plan" && <p>No active randomization plan. <Link className="underline" href={`/studies/${studyId}/randomization`}>Open random assignment</Link> if this Study requires it.</p>}
      {status.mode === "standalone" && <><p>The active plan is standalone. Enrollment linkage can only be enabled before the first assignment.</p>
        {status.canEnable && !archived && <><p>Use this task&apos;s root unit type, occasion and published instrument version as the enrollment definition for every assignment unit. This choice is permanent.</p><button className={button} disabled={busy} onClick={() => { if (window.confirm("Enable permanent enrollment linkage using this task's unit type, occasion and instrument version? Every subsequent assignment requires a current eligible enrollment decision.")) void run(async () => { await rpc("collection_enable_assignment_link_v1", { p_task_id: task.id }); await refresh(); }, "Enrollment linkage enabled."); }}>Enable enrollment linkage</button></>}
      </>}
      {status.mode === "linked" && <>
        <p>Linked enrollment: {status.unitType} · {status.occasion} · {status.instrument} v{status.version}</p>
        {!status.matchesTask ? <p>This task is not the designated enrollment assessment.</p> : <>
          {assigned ? <p>Assigned. Subsequent response corrections do not change the original enrollment commitment or allocation.</p> : latest ? <p>{latest.eligible ? "Eligible" : "Not eligible"} · Decision {latest.decision_revision} · Response revision {latest.response_revision}{latest.response_revision !== task.latest_revision ? " (stale; review the current response)" : ""}</p> : <p>No enrollment decision recorded.</p>}
          {!archived && !assigned && task.latest_revision > 0 && <form className="grid gap-2" onSubmit={e => {
            e.preventDefault();
            if (unsaved || !decision || !note.trim() || (decision === "eligible" && !stratum)) return;
            if (!window.confirm("Commit this eligibility decision against the saved response revision? The decision will be retained permanently.")) return;
            void run(async () => { await rpc("collection_commit_enrollment_v1", { p_task_id: task.id, p_expected_revision: task.latest_revision, p_expected_decision_revision: latest?.decision_revision ?? 0, p_eligible: decision === "eligible", p_stratum_id: decision === "eligible" ? stratum : null, p_eligibility_note: note.trim() }); await refresh(); }, "Enrollment decision recorded.");
          }}>
            {unsaved && <p role="status">Save or discard the unsaved response edits before committing enrollment.</p>}
            <p>Review the saved response (revision {task.latest_revision}), not unsaved edits. Apply the Study&apos;s prespecified eligibility and stratification rules. The software does not infer eligibility.</p>
            <label className="grid gap-1">Eligibility decision<select className={field} value={decision} required onChange={e => setDecision(e.target.value as typeof decision)}><option value="">Select decision</option><option value="eligible">Eligible for assignment</option><option value="ineligible">Not eligible / withdraw prior decision</option></select></label>
            {decision === "eligible" && <label className="grid gap-1">Committed stratum<select className={field} value={stratum} required onChange={e => setStratum(e.target.value)}><option value="">Select stratum</option>{status.strata.map(s => <option key={s} value={s}>{s}</option>)}</select></label>}
            <label className="grid gap-1">Eligibility and stratification justification<textarea className={field} required maxLength={500} rows={2} value={note} onChange={e => setNote(e.target.value)}/></label>
            <button className={button} disabled={busy || unsaved || !decision || !note.trim() || (decision === "eligible" && !stratum)}>Commit enrollment decision</button>
          </form>}
          {!task.latest_revision && <p>Record the enrollment response before committing a decision.</p>}
          {!!status.history.length && <details><summary className="cursor-pointer">Enrollment decision history (latest 50)</summary><ul className="mt-2 grid gap-2">{status.history.map(d => <li className="break-words border-t border-black/10 pt-2 dark:border-white/15" key={d.id}>Decision {d.decision_revision} · response {d.response_revision} · {d.eligible ? `Eligible · ${d.stratum_id}` : "Not eligible"} · {new Date(d.committed_at).toLocaleString()}<br/>{d.eligibility_note}{d.assignment_id && <p>Used in assignment {d.assignment_id}</p>}</li>)}</ul></details>}
          <Link className="underline" href={`/studies/${studyId}/randomization`}>Open random assignment</Link>
        </>}
      </>}
      <button className={secondary} disabled={busy} onClick={() => void run(refresh)}>Refresh enrollment status</button>
    </div>}
  </div>;
}
