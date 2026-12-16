"use client";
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
    if (error.code === "BS001") return "The Study sponsor has insufficient collection allowance. Existing records remain readable.";
    if (error.code === "P0001" && "message" in error && typeof error.message === "string") return error.message;
  }
  return "Registration could not be confirmed. Refresh and check the registry before retrying.";
}
export function ResearchUnitsWorkspace({studyId,archived,overview,filters,recommendations}: {studyId:string;archived:boolean;overview:Overview;filters:Filters;recommendations:CollectionProtocolDefaults|null}) {
  const router = useRouter();
  const defaultType = singleRecommendation(recommendations?.unitTypes);
  const [researchId,setResearchId] = useState("");
  const [unitType,setUnitType] = useState(defaultType);
  const [parent,setParent] = useState<Unit|null>(null);
  const [registrationOpen,setRegistrationOpen] = useState(false);
  const registrationRef = useRef<HTMLElement>(null);
  const [busy,setBusy] = useState(false), locked = useRef(false);
  const [message,setMessage] = useState(""), [error,setError] = useState("");
  const base = `/studies/${studyId}/research-units`;
  const href = (changes:Partial<Filters>) => unitHref(studyId,filters,changes);
  const selected = overview.selected;
  async function register() {
    if (locked.current || archived) return;
    locked.current = true; setBusy(true); setMessage(""); setError("");
    try {
      const result = await createClient().rpc("collection_register_unit_v1", {p_study_id:studyId,p_research_id:researchId.trim(),p_unit_type:unitType.trim(),p_parent_id:parent?.id ?? null});
      if (result.error || !result.data) throw result.error ?? new Error("Missing registration result");
      setResearchId(""); setUnitType(defaultType); setParent(null); setRegistrationOpen(false);
      setMessage("Research unit registered (or already registered with the same attributes).");
      router.push(`${href({q:"",progress:"all",offset:0,unit:String(result.data),taskOffset:0})}#unit-overview`); router.refresh();
    } catch(e) { setError(registrationError(e)); }
    finally { locked.current=false; setBusy(false); }
  }
  return <div className="mt-6 grid gap-6">
    <section className={panel}>
      <p className="text-sm">Synthetic research data only. Use pseudonymous IDs; do not enter real participant information. Hosted research unit records share Collection&apos;s access and managed-storage protections. {archived ? "This Study is archived; records are read-only." : "Units registered here are also available in Data collection."}</p>
      <Link className="mt-2 inline-block text-sm underline" href={`/studies/${studyId}/collection`}>Open data collection</Link>
    </section>
    <section aria-label="Study collection activity" className="grid gap-3 sm:grid-cols-3">
      {[["Registered units",overview.totals.units],["Scheduled assessments",overview.totals.scheduled],["Responses recorded",overview.totals.recorded]].map(([label,value])=><div key={label} className={panel}><p className="text-sm text-black/60 dark:text-white/60">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}
      <p className="text-xs text-black/60 dark:text-white/60 sm:col-span-3">Study-wide totals, including all unit types. One recorded response per assessment, regardless of corrections. These counts do not establish participation, eligibility, missing assessments or study completion.</p>
    </section>
    <div aria-live="polite" className={message||error||busy?"text-sm":"sr-only"}><p role="status">{busy?"Registering…":message}</p>{error&&<p role="alert" className="border border-red-500/40 p-2">{error}</p>}</div>
    {!archived && <section ref={registrationRef} className={panel}>
      <button type="button" className="flex w-full items-center justify-between text-left font-semibold" aria-expanded={registrationOpen} onClick={()=>setRegistrationOpen(x=>!x)}>Register research unit<span aria-hidden="true">{registrationOpen?"▾":"▸"}</span></button>
      {registrationOpen && <UnitRegistrationForm researchId={researchId} unitType={unitType} parent={parent} busy={busy} recommendations={recommendations} onResearchId={setResearchId} onUnitType={setUnitType} onClearParent={()=>setParent(null)} onRegister={()=>void register()}/>}
    </section>}
    <section className={panel}>
      <h2 className="text-lg font-semibold">Unit registry</h2>
      <form key={`${filters.q}:${filters.progress}`} action={base} method="get" onSubmit={e=>{e.preventDefault(); if(busy)return; const data=new FormData(e.currentTarget); const query=String(data.get("q")??"").trim(); const progress=String(data.get("progress")??"all") as Filters["progress"]; router.push(href({q:query,progress,offset:0,unit:null,taskOffset:0}));}} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="grid flex-1 gap-1 text-sm">Search ID or unit type<input className={field} name="q" defaultValue={filters.q} maxLength={128}/></label>
        <label className="grid gap-1 text-sm">Assessment activity<select className={field} name="progress" defaultValue={filters.progress}><option value="all">All units</option><option value="unscheduled">No assessments scheduled</option><option value="unrecorded">Has unrecorded assessments</option><option value="recorded">All scheduled responses recorded</option></select></label>
        <button className={button}>Search</button><Link className={secondary} href={base}>Clear filters</Link>
      </form>
      <p className="mt-3 text-sm">{overview.matched} matching units · {overview.totals.units} registered</p>
      {!overview.units.length && <p className="mt-3 text-sm">{overview.matched ? "No units on this page." : "No matching research units."}</p>}
      {!!overview.units.length && <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-black/10 dark:border-white/15"><th scope="col" className="p-2">Research ID</th><th scope="col" className="p-2">Unit type</th><th scope="col" className="p-2">Parent</th><th scope="col" className="p-2">Assessment activity</th>{!archived&&<th scope="col" className="p-2">Registration</th>}</tr></thead><tbody>{overview.units.map(u=><tr key={u.id} className="border-b border-black/10 dark:border-white/15"><td className="break-all p-2"><Link className="font-medium underline underline-offset-2" href={`${href({unit:u.id,taskOffset:0})}#unit-overview`}>{u.research_id}</Link></td><td className="p-2">{u.unit_type}</td><td className="break-all p-2">{u.parent_id?<Link className="underline" href={`${href({unit:u.parent_id,taskOffset:0})}#unit-overview`}>{u.parent_research_id}</Link>:"None"}</td><td className="p-2">{progressLabel(u)}</td>{!archived&&<td className="p-2"><button type="button" className={secondary} disabled={busy} onClick={()=>{setParent(u);setRegistrationOpen(true);registrationRef.current?.scrollIntoView?.({block:"start"});}}>Use as parent</button></td>}</tr>)}</tbody></table></div>}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">{filters.offset>0&&<Link className={secondary} href={href({offset:Math.max(0,filters.offset-UNIT_PAGE_SIZE)})}>Previous units</Link>}<span>Page {Math.floor(filters.offset/UNIT_PAGE_SIZE)+1}</span>{filters.offset+UNIT_PAGE_SIZE<overview.matched&&<Link className={secondary} href={href({offset:filters.offset+UNIT_PAGE_SIZE})}>Next units</Link>}<button className={secondary} onClick={()=>router.refresh()}>Refresh</button></div>
    </section>
    {filters.unit && <section id="unit-overview" className={`${panel} scroll-mt-4`}>
      {selected ? <>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="break-all text-lg font-semibold">{selected.research_id}</h2><Link className={secondary} href={href({unit:null,taskOffset:0})}>Close unit</Link></div>
        <p className="mt-2 text-sm">{selected.unit_type} · Parent: {selected.parent_id?<Link className="underline" href={href({unit:selected.parent_id,taskOffset:0})}>{selected.parent_research_id}</Link>:"None"}</p>
        <p className="mt-1 text-sm">Registered <time dateTime={selected.created_at}>{selected.created_at.slice(0,10)} (UTC)</time></p>
        <h3 className="mt-4 font-medium">Collection activity</h3><p className="mt-1 text-sm">{progressLabel(selected)}</p>
        <p className="mt-1 text-xs text-black/60 dark:text-white/60">Task creation dates are not assessment dates. Recorded responses may contain explicit missing values.</p>
        <ul className="mt-3 grid gap-2">{overview.tasks.map(t=><li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-2 text-sm dark:border-white/15"><div><p>{t.occasion} · {t.title} v{t.instrument_version}</p><p className="text-xs text-black/60 dark:text-white/60">{t.revision?`Response recorded (revision ${t.revision})`:"No response recorded"}</p></div><Link className={secondary} href={`/studies/${studyId}/collection?task=${t.id}#collection-task`}>Open task</Link></li>)}</ul>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">{filters.taskOffset>0&&<Link className={secondary} href={`${href({taskOffset:Math.max(0,filters.taskOffset-UNIT_PAGE_SIZE)})}#unit-overview`}>Previous assessments</Link>}{filters.taskOffset+UNIT_PAGE_SIZE<selected.scheduled_count&&<Link className={secondary} href={`${href({taskOffset:filters.taskOffset+UNIT_PAGE_SIZE})}#unit-overview`}>Next assessments</Link>}</div>
      </>:<p className="text-sm">Research unit not found in this Study.</p>}
    </section>}
  </div>;
}
