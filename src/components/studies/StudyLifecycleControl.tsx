"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { changeStudyLifecycle } from "@/app/studies/lifecycle-actions";

export function StudyLifecycleControl({ studyId, lifecycle }: { studyId: string; lifecycle: "active" | "archived" }) {
  const restoring = lifecycle === "archived";
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState(changeStudyLifecycle.bind(null, studyId), null);
  const verb = restoring ? "Restore Study" : "Archive Study";
  return <section className="mt-8 rounded-2xl border border-black/10 p-5 dark:border-white/15">
    <h2 className="text-lg font-semibold">Study management</h2>
    <p className="mt-2 text-sm text-black/60 dark:text-white/60">{restoring ? "Restoring uses an active Study slot from the sponsoring account. Existing membership and permissions are retained." : "Archive a Study when active research work is complete. This releases its active Study slot, not its hosted storage. Research records are retained, but operations that require an active Study may be unavailable until restored."}</p>
    {!confirming ? <button type="button" onClick={() => setConfirming(true)} className="mt-3 rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20">{verb}</button> :
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="lifecycle" value={restoring ? "active" : "archived"} />
        <p className="text-sm font-medium">{restoring ? "Confirm restoring this Study?" : "Confirm archiving this Study?"}</p>
        {state?.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}{" "}<Link href="/membership" className="underline">View your membership</Link></p>}
        <div className="flex flex-wrap gap-2"><button disabled={pending} type="submit" className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60">{pending ? "Updating…" : verb}</button><button disabled={pending} type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20">Cancel</button></div>
      </form>}
  </section>;
}
