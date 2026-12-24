import { packageTitle } from "@/lib/blinding/stage-context";
import Link from "next/link";

type Stage = { id: string; created: string; status: string };

export function PackageList({ studyId, rows, canAdd, create, archived }: {
  studyId: string; rows: Stage[]; archived?: boolean; canAdd: boolean; create: (form: FormData) => Promise<void>;
}) {
  return <div className="mt-4 space-y-4 text-sm">
    {archived && <p>Archived Study · Review existing packages here. Restore the Study before creating a package.</p>}
    <ol className="space-y-3" aria-label="Blinding packages, newest first">
      {rows.map((row, index) => <li key={row.id} className="rounded-xl border border-black/15 p-3 dark:border-white/20">
        <p className="font-semibold">{packageTitle(row.id, row.created, rows.length - index)}</p>
        <p className="mt-1">{row.status}</p>
        <p className="mt-1 break-all font-mono text-xs">{row.id}</p>
        <Link aria-label={`Open package ${rows.length - index}${index === 0 ? " · Open blinding" : ""}`} className="mt-3 inline-block rounded-lg bg-foreground px-4 py-2 font-medium text-background"
          href={`/studies/${studyId}/blinding/${row.id}`}>
          {index === 0 ? "Open blinding" : `Open package ${rows.length - index}`}{index === 0 && rows.length > 1 && <span> · Package {rows.length}</span>}
        </Link>
      </li>)}
    </ol>
    {canAdd && <details>
      <summary className="cursor-pointer py-2 font-semibold underline">Start another package</summary>
      <form action={create} className="mt-2 space-y-3">
        <input type="hidden" name="studyId" value={studyId} />
        <input type="hidden" name="intent" value="additional" />
        {rows.map(row => <input key={row.id} type="hidden" name="expectedWorkflow" value={row.id} />)}
        <p>For a later stage such as outcomes, start a separate plan. Earlier receipts and deliveries stay in place. Study roles and file protection still apply.</p>
        <p>Use approved baseline bands for strata. Confirm the linkage plan before matching units across waves. Matching labels alone cannot establish identity.</p>
        <p>Codes do not carry over. If waves need the same codes, stop and review the design. Shared identifiers or small groups may reveal information across packages.</p>
        <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="independent" required />
          <span>I have reviewed linkage risks and can use independent mappings, locks and release decisions.</span></label>
        <button className="rounded-lg bg-foreground px-4 py-2 font-medium text-background" type="submit">Create separate workflow</button>
      </form>
    </details>}
  </div>;
}

export function PackageScope({ studyId, id, receipt, lock, title }: {
  studyId: string; id: string; receipt?: string; lock?: boolean; title?: string;
}) {
  return <section aria-label="Package scope" className="my-4 space-y-2 rounded-xl border border-black/15 p-4 text-sm dark:border-white/20">
    <div className="flex flex-wrap justify-between gap-2">
      <strong className="break-all">{title ?? packageTitle(id)}</strong>
      <Link className="underline" href={`/studies/${studyId}#packages`}>All blinding packages</Link>
    </div>
    <div className="text-xs">
      <p className="break-all">Workflow · {id}</p>
      {receipt && <p className="break-all">Transformation · {receipt}</p>}
    </div>
    {lock !== undefined && <p>Analysis lock {lock ? "required" : "optional"} for this package. Authorization and release apply here only. Check linked data before disclosure.</p>}
    {!receipt && <p>Study roles apply across packages. Review the plan and recipients. For stratification, confirm the approved bands before blinding. Codes do not imply rank, eligibility or assignment.</p>}
    {receipt && lock === undefined && <p>Check the recipient and saved copy. Keep each package in a separate folder even when filenames match.</p>}
  </section>;
}
