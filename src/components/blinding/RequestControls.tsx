"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { stageTime } from "@/lib/blinding/stage-context";

export function WorkflowNavigation({ current, children }: { current: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = nav.current;
    const active = strip?.querySelector('[aria-current="page"]');
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    const bounds = strip.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      strip.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
    }
  }, [current]);
  return <nav ref={nav} aria-label="Blinding workflow sections"
    className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
    {children}
  </nav>;
}

type Choice = { id: string; lockId: string; registeredAt: string; label: string };

export function RequestControls({ required, locks }: { required: boolean; locks: Choice[] }) {
  const [id, setId] = useState("");
  const selected = locks.find(lock => lock.id === id);
  const blocked = !selected && (required || id !== "");
  return <>
    <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
      <label className="font-medium" htmlFor="analysisLockId">Analysis lock for unblinding</label>
      <select className="w-full rounded-lg border bg-transparent px-3 py-2"
        id="analysisLockId" name="analysisLockId" required={required}
        value={id} onChange={event => setId(event.target.value)} aria-describedby="lock-choice">
        <option value="">{required ? "Choose a lock" : "No analysis lock"}</option>
        {id && !selected && <option value={id} disabled>Lock unavailable</option>}
        {locks.map(lock => <option key={lock.id} value={lock.id}>{lock.label}</option>)}
      </select>
      <div id="lock-choice" aria-live="polite">
        {selected ? <>
          <strong>{selected.label}</strong>
          <p>Registered {stageTime(selected.registeredAt)}</p>
          <p>Lock ID · {selected.lockId}</p>
          <p>The request will be permanently linked to this lock.</p>
        </> : id ? <strong>Lock unavailable. Review your choice again.</strong>
          : required ? <strong>{locks.length ? "Choose a lock to request unblinding." : "Register an analysis lock first."}</strong>
          : <p>This plan allows a request without a lock. No lock will be linked.</p>}
      </div>
    </div>
    <button className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
      type="submit" disabled={blocked}>Request unblinding</button>
  </>;
}
