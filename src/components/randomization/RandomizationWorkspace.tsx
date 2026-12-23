"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { buildAllocationCsv, formatReadyRoster } from "@/lib/collection/assignment";
import { createClient } from "@/lib/supabase/client";
import { mappedSummary, type ProtocolProvenance } from "@/lib/randomization/protocol-provenance";
import { ordinaryPlanEditorInitial, type PlanEditorInitial, type conditionChoices } from "@/lib/randomization/protocol-defaults";
import { RANDOMIZATION_LIMITS, type RandomizationMethod } from "@/lib/randomization/plan";
import { CAPABILITIES, METHOD_LABELS, HISTORY_PAGE_SIZE, buildPlan, historyHref, parseRoster, parseUnitIds, type Capability, type Certificate, type Grant, type HistoryKind, type Member, type Offsets, type PlanArm, type PlanStratum, type Workflow } from "@/lib/randomization/workspace";

const inputClass = "mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50";
const primary = "rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "rounded-lg border border-black/15 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-white/20";
const linkClass = "text-sm font-medium underline underline-offset-4 disabled:opacity-50";
const muted = "text-sm text-black/60 dark:text-white/60";
const panel = "mt-6 rounded-2xl border border-black/10 p-5 dark:border-white/15";
const tableClass = "w-full text-left text-sm [&_td]:p-2 [&_th]:p-2 [&_tr]:border-b [&_tr]:border-black/10 dark:[&_tr]:border-white/15 [&_td]:break-words";

interface Props { studyId: string; studyName: string; userId: string; archived: boolean; capabilities: Capability[]; canManage: boolean; workflow: Workflow | null; members: Member[]; offsets: Offsets; collectionIntegrated?: boolean; enrollmentPlanning?: boolean; choices?: ReturnType<typeof conditionChoices>; initialNotice?: string; initialPlan?: PlanEditorInitial; protocolReference?: string; planProvenance?: ProtocolProvenance | null }
type RpcArgs = Record<string, unknown>;
type Execute = (message: string, work: () => Promise<void | string>, refresh?: boolean) => Promise<boolean>;
const safeErrors = new Set([
  "Randomization workflow not found or access denied.", "Study is archived.", "Assignment request conflict.",
  "Invalid assignment roster.", "Invalid unit or stratum identifier.", "Duplicate or previously assigned unit.",
  "Linked assignment requires current committed enrollment and matching stratum.", "Revoke collection task grants before granting other capabilities in a linked Study.",
  "Randomization capacity exhausted.", "Recipient is not authorized for revelation.", "Disclosure request conflict.",
  "Invalid disclosure selection.", "Disclosure authorization not found.", "Disclosure not authorized.", "Revelation request conflict.", "Certificate not found or access denied.",
  "Study membership and capability management required.", "Invalid randomization capabilities.", "Valid account email required.",
  "No existing account found for that email.", "A blinded analyst cannot receive randomization revelation capability in v48.",
  "A blinded analyst cannot receive randomization revelation capability in v48",
  "Invalid randomization plan.", "Randomization configuration not authorized.", "Unable to activate the plan. Check the workflow status before retrying.",
  "Unable to confirm activation. Check the workflow status before retrying.", "Randomization activation is not configured.",
]);
async function rpc(name: string, args: RpcArgs) {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw new Error(safeErrors.has(error.message) ? error.message : "Request failed or could not be confirmed. Refresh the workflow before retrying.");
  if (data === null || data === undefined) throw new Error("Request returned no result. Refresh the workflow before retrying.");
  return data;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}
function date(value: string) { return value.replace("T", " ").replace(/(\+00:00|Z)$/, " UTC"); }
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className={panel}><h2 className="text-lg font-semibold">{title}</h2><div className="mt-3 space-y-3">{children}</div></section>;
}
function Pager({ kind, offsets, count }: { kind: HistoryKind; offsets: Offsets; count: number }) {
  if (!offsets[kind] && count < HISTORY_PAGE_SIZE) return null;
  return <nav aria-label={`${kind} pages`} className="flex flex-wrap items-center gap-4 text-sm">
    {offsets[kind] > 0 && <Link className={linkClass} href={historyHref(offsets, kind, Math.max(0, offsets[kind]-HISTORY_PAGE_SIZE))}>Previous</Link>}
    <span>{count ? `${offsets[kind]+1}–${offsets[kind]+count}` : "No events on this page"}</span>
    {count === HISTORY_PAGE_SIZE && <Link className={linkClass} href={historyHref(offsets, kind, offsets[kind]+HISTORY_PAGE_SIZE)}>Next</Link>}
  </nav>;
}
function PermissionEditor({ members, userId, studyId, execute, busy }: { members: Member[]; userId: string; studyId: string; execute: Execute; busy: boolean }) {
  const [selected, setSelected] = useState(userId);
  const member = members.find(m=>m.userId === selected);
  return <Section title="Randomization access">
    <Field label="Account"><select className={inputClass} value={selected} onChange={e=>setSelected(e.target.value)}>
      {members.map(m=><option key={m.userId} value={m.userId}>{m.email ?? m.userId}{m.userId===userId ? " (you)" : ""}</option>)}
      <option value="new">Add an existing BlindStats account</option>
    </select></Field>
    <PermissionForm key={`${selected}:${member?.capabilities.join(",") ?? ""}`} member={member} adding={selected==="new"} members={members} studyId={studyId} execute={execute} busy={busy} onAdded={setSelected}/>
  </Section>;
}
function PermissionForm({ member, adding, members, studyId, execute, busy, onAdded }: { member: Member | undefined; adding: boolean; members: Member[]; studyId: string; execute: Execute; busy: boolean; onAdded: (id: string)=>void }) {
  const [email, setEmail] = useState(member?.email ?? "");
  const [caps, setCaps] = useState<Capability[]>(member?.capabilities ?? []);
  return <form className="space-y-3" onSubmit={e=>{
    e.preventDefault();
    void execute("Randomization access saved.", async()=>{
      if (adding && members.some(m=>m.email?.toLowerCase()===email.trim().toLowerCase())) throw new Error("Select the existing Study account to edit its permissions.");
      if (adding && !caps.length) throw new Error("Choose at least one capability for the new account.");
      const result = await rpc("set_randomization_capabilities_v1", {p_study_id:studyId,p_email:email.trim(),p_capabilities:caps});
      if (adding && typeof result === "string") onAdded(result);
    });
  }}>
    {adding && <Field label="Account email"><input type="email" className={inputClass} value={email} required maxLength={320} onChange={e=>setEmail(e.target.value)}/></Field>}
    <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">Capabilities</legend>
      {CAPABILITIES.map(([cap,label])=><label key={cap} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={caps.includes(cap)} onChange={e=>setCaps(old=>e.target.checked?[...old,cap]:old.filter(c=>c!==cap))}/>{label}</label>)}
    </fieldset>
    <p className={muted}>Saving replaces only this account&apos;s randomization capabilities. Removing revelation access invalidates earlier disclosure authorizations.</p>
    <button className={primary} disabled={busy || !email} type="submit">Save access</button>
  </form>;
}
function PlanEditor({ studyId, execute, busy, requestId, choices, initialNotice, initialPlan: seed, protocolReference }: { studyId: string; execute: Execute; busy: boolean; requestId: (key:string)=>string; choices?: ReturnType<typeof conditionChoices>; initialNotice?: string; initialPlan?: PlanEditorInitial; protocolReference?: string }) {
  // Seed once per mount. Refreshes must never overwrite the researcher’s edits.
  const [initialPlan] = useState(seed);
  const [notice] = useState(initialNotice);
  const [initial] = useState(() => initialPlan ?? ordinaryPlanEditorInitial());
  const [sourceReference] = useState(() => initialPlan ? protocolReference : undefined);
  const [method,setMethod]=useState<RandomizationMethod["kind"]>(initial.method);
  const [arms,setArms]=useState<PlanArm[]>(initial.arms);
  const [strata,setStrata]=useState<PlanStratum[]>(initial.strata);
  const [blocks,setBlocks]=useState(initial.blocks);
  const complete=method==="complete";
  const basisSize=arms.reduce((total,a)=>total+Number(a.ratio),0);
  const zeroCount=complete&&strata.some(s=>s.counts.some(c=>c.trim()!==""&&Number(c)===0));
  function changeArm(i:number, field:keyof PlanArm,value:string) {setArms(old=>old.map((a,j)=>i===j?{...a,[field]:value}:a));}
  function changeStratum(i:number, patch:Partial<PlanStratum>) {setStrata(old=>old.map((s,j)=>i===j?{...s,...patch}:s));}
  function submit(e:FormEvent) {
    e.preventDefault();
    void execute("Randomization plan activated.",async()=>{
      const plan=buildPlan(arms,method,strata,blocks);
      const total=plan.strata.reduce((n,s)=>n+s.capacity,0);
      const warning=plan.method.kind==="complete"&&plan.strata.some(s=>s.fixedCounts?.some(n=>n===0))?" Some strata exclude at least one treatment arm; verify that this is intentional.":"";
      if (!window.confirm(`Activate ${METHOD_LABELS[plan.method.kind]} for ${total} units across ${plan.strata.length} stratum/strata? Treatment arms, method and capacities cannot be changed after activation.${warning}`)) return "Activation cancelled.";
      const id=requestId(`activate:${JSON.stringify(plan)}`);
      const response=await fetch(`/api/studies/${studyId}/randomization/activate`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workflowId:id,plan,...(sourceReference ? {protocolReference:sourceReference} : {})})});
      if(!response.ok){const result=await response.json().catch(()=>null);throw new Error(safeErrors.has(result?.error)?result.error:"Unable to confirm activation. Refresh the workflow before retrying.");}
    });
  }
  return <Section title="Randomization plan"><form onSubmit={submit} className="space-y-4">
    {initialPlan && notice && <p className={muted}>{notice}</p>}
    {!initialPlan && choices && <p className={muted}>
      {choices.source.kind==="draft" ? `Saved Protocol draft · Revision ${choices.source.revision}` : `Protocol version ${choices.source.version}`} lists “Random assignment”. Choose the method below. The starting method and ratios are ordinary defaults.
      You can copy condition names into individual arms. Copied labels are manual edits. No Protocol link is saved. Enter a person manually only if units will be assigned to them.
    </p>}
    {!initialPlan && !choices && <p className={muted}>This plan starts with editable defaults. A general “Random assignment” label cannot select a method. Choose the method and replace A and B with the intended arms. Include a team member only if units will be assigned to that person.</p>}
    <Field label="Method"><select className={inputClass} value={method} onChange={e=>setMethod(e.target.value as RandomizationMethod["kind"])}>{Object.entries(METHOD_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Field>
    <p className={muted}><span className="block font-medium sm:hidden">{METHOD_LABELS[method]}</span>{complete?"Final counts are fixed at the specified capacities.":method==="independent"?"Each assignment uses the target probabilities independently; final counts are not fixed.":method==="merged-block"?"Two independently shuffled basis sequences are merged. Exact final balance is not guaranteed.":"Each completed block has the specified allocation ratio."}</p>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Treatment arms</legend>
      {arms.map((arm,i)=><div key={i} className="flex flex-wrap items-end gap-2">
        <div className="min-w-32 flex-1"><Field label={`Arm ${i+1}`}><input className={inputClass} value={arm.id} required maxLength={128} onChange={e=>changeArm(i,"id",e.target.value)}/></Field></div>
        {!complete && <div className="w-24"><Field label={`Ratio ${i+1}`}><input className={inputClass} type="number" min="1" step="1" value={arm.ratio} required onChange={e=>changeArm(i,"ratio",e.target.value)}/></Field></div>}
        {arms.length>2 && <button type="button" className={secondary} disabled={busy} onClick={()=>{setArms(old=>old.filter((_,j)=>j!==i));setStrata(old=>old.map(s=>({...s,counts:s.counts.filter((_,j)=>j!==i)})));}}>Remove arm {i+1}</button>}
        {!initialPlan && choices && <label className="w-full min-w-0 text-sm">Copy condition to arm {i+1}
          <select className={inputClass} value="" disabled={busy} onChange={e=>{
            const name=e.target.value;
            if (choices.names.includes(name) && !arms.some(a=>a.id.trim()===name) &&
              (!arm.id || window.confirm(`Replace arm ${i+1} “${arm.id}” with “${name}”? Ratios and counts stay in place.`))) changeArm(i,"id",name);
          }}>
            <option value="">{arm.id.trim() ? "Replace label (optional)" : "Copy condition name (optional)"}</option>
            {choices.names.map(name=><option key={name} disabled={arms.some(a=>a.id.trim()===name)}>{name}</option>)}
          </select>
        </label>}
      </div>)}
      <button type="button" className={secondary} disabled={busy||arms.length>=RANDOMIZATION_LIMITS.arms} onClick={()=>{setArms(old=>[...old,{id:"",ratio:"1"}]);setStrata(old=>old.map(s=>({...s,counts:[...s.counts,""]})));}}>Add arm</button>
    </fieldset>
    {method==="merged-block"&&Number.isSafeInteger(basisSize)&&basisSize>=2&&<p className={muted}>Basis block size: {basisSize}</p>}
    {method==="permuted-block" && <Field label="Block sizes (comma-separated)"><input className={inputClass} value={blocks} required onChange={e=>setBlocks(e.target.value)}/><span className={muted}>One size for fixed blocks; multiple sizes for variable blocks.</span></Field>}
    <fieldset className="space-y-3"><legend className="text-sm font-medium">Strata and recruitment capacity</legend>
      {strata.map((s,i)=><div key={i} className="space-y-2 rounded-lg border border-black/10 p-3 dark:border-white/15">
        <Field label={`Stratum ${i+1}`}><input className={inputClass} value={s.id} maxLength={128} required onChange={e=>changeStratum(i,{id:e.target.value})}/></Field>
        {complete?<div className="grid gap-2 sm:grid-cols-2">{arms.map((a,j)=><Field key={j} label={`Count: ${a.id || `arm ${j+1}`}`}><input className={inputClass} type="number" min="0" step="1" value={s.counts[j]} required onChange={e=>changeStratum(i,{counts:s.counts.map((v,k)=>k===j?e.target.value:v)})}/></Field>)}<p className={muted}>Capacity: {s.counts.reduce((sum,v)=>sum+Number(v||0),0)}</p></div>:<Field label="Capacity"><input className={inputClass} type="number" min="1" step="1" value={s.capacity} required onChange={e=>changeStratum(i,{capacity:e.target.value})}/></Field>}
        {strata.length>1&&<button type="button" className={secondary} disabled={busy} onClick={()=>setStrata(old=>old.filter((_,j)=>j!==i))}>Remove stratum {i+1}</button>}
      </div>)}
      <button type="button" className={secondary} disabled={busy||strata.length>=RANDOMIZATION_LIMITS.strata} onClick={()=>setStrata(old=>[...old,{id:"",capacity:"",counts:arms.map(()=>"")}])}>Add stratum</button>
    </fieldset>
    {zeroCount&&<p className="text-sm text-amber-700 dark:text-amber-300">At least one stratum excludes a treatment arm. Verify that the zero counts are intentional.</p>}
    <p className={muted}>Allocations are concealed from ordinary research users, not from trusted infrastructure operators. Study file encryption settings do not apply.</p>
    <button className={primary} disabled={busy} type="submit">Activate plan</button>
  </form></Section>;
}
function AssignmentForm({ workflow, busy, execute, requestId, finish, collectionIntegrated }: {workflow:Workflow;collectionIntegrated:boolean;busy:boolean;execute:Execute;requestId:(key:string)=>string;finish:(key:string,cert:Certificate)=>void}) {
  const [text,setText]=useState("");
  const [selected,setSelected]=useState(workflow.strata?.[0]?.id??"");
  return <Section title="Randomly assign units"><form className="space-y-3" onSubmit={e=>{
    e.preventDefault();void execute("Assignment recorded. No allocations have been revealed.",async()=>{
      const roster=parseRoster(text,selected,workflow.strata??[]);
      if(!window.confirm(`Randomly assign ${roster.length} unit(s)? Assignment is permanent and does not reveal treatment.`))return "Assignment cancelled.";
      const key=`assign:${workflow.workflowId}:${JSON.stringify(roster)}`;
      const cert=await rpc("assign_randomization_v1",{p_workflow_id:workflow.workflowId,p_event_id:requestId(key),p_roster:roster});
      finish(key,cert as Certificate);setText("");
    });
  }}>
    {collectionIntegrated && <div className="space-y-2"><p className={muted}>Enrollment-linked plan. Assignment requires a current eligible enrollment decision and its committed stratum. Load up to 1,000 ready units, then review or remove units before assignment.</p><button type="button" className={secondary} disabled={busy} onClick={()=>{if(text.trim()&&!window.confirm("Replace the current roster with committed enrollment units?"))return;void execute("Committed enrollment roster loaded.",async()=>{const ready=formatReadyRoster(await rpc("collection_ready_roster_v1",{p_study_id:workflow.studyId}));setText(ready);if(!ready)throw new Error("No units have current eligible enrollment decisions awaiting assignment.");},false);}}>Load committed enrollment roster</button></div>}
    {(workflow.strata?.length??0)>1 && <Field label="Default stratum"><select className={inputClass} value={selected} onChange={e=>setSelected(e.target.value)}>{workflow.strata?.map(s=><option key={s.id} value={s.id}>{s.id} ({s.capacity-s.assignedCount} remaining)</option>)}</select></Field>}
    <Field label="Randomization-unit identifiers"><textarea className={`${inputClass} min-h-24`} value={text} required placeholder="P-001" onChange={e=>setText(e.target.value)}/></Field>
    <p className={muted}>Use pseudonymous IDs, one per line.{(workflow.strata?.length??0)>1?" For mixed-stratum batches, paste ID and stratum in two tab-separated columns (no header).":""} Up to 1,000 units.</p>
    <button className={primary} disabled={busy||!text.trim()} type="submit">Randomly assign</button>
  </form></Section>;
}
function ReleaseForm({ workflow, members, selectedUnits, setSelectedUnits, execute, busy, requestId, clear }: {workflow:Workflow;members:Member[];selectedUnits:string;setSelectedUnits:(v:string)=>void;execute:Execute;busy:boolean;requestId:(key:string)=>string;clear:(key:string)=>void}) {
  const recipients=members.filter(m=>m.canReveal);
  const [recipient,setRecipient]=useState("");
  return <Section title="Authorize allocation disclosure">
    {!recipients.length?<p className={muted}>No account currently has allocation revelation access. Ask a Study permission manager to provision a recipient.</p>:<form className="space-y-3" onSubmit={e=>{
      e.preventDefault();void execute("Disclosure authorized. The recipient can now reveal the selected allocations.",async()=>{
        const units=parseUnitIds(selectedUnits);
        if (!recipients.some(m=>m.userId===recipient)) throw new Error("Select an authorized recipient.");
        if (!window.confirm(`Authorize disclosure of ${units.length} allocation(s) to ${recipients.find(m=>m.userId===recipient)?.email??recipient}?`)) return "Authorization cancelled.";
        const key=`release:${workflow.workflowId}:${recipient}:${JSON.stringify(units)}`;
        await rpc("authorize_randomization_disclosure_v1",{p_workflow_id:workflow.workflowId,p_grant_id:requestId(key),p_recipient_id:recipient,p_unit_ids:units});
        clear(key);setSelectedUnits("");
      });
    }}>
      <Field label="Recipient"><select className={inputClass} required value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">Select recipient</option>{recipients.map(m=><option key={m.userId} value={m.userId}>{m.email??m.userId}</option>)}</select></Field>
      <Field label="Assigned unit identifiers"><textarea className={`${inputClass} min-h-24`} required value={selectedUnits} onChange={e=>setSelectedUnits(e.target.value)} placeholder="P-001"/></Field>
      <p className={muted}>Enter one assigned ID per line, or select a batch from assignment history below.</p>
      <button className={primary} disabled={busy||!recipient||!selectedUnits.trim()} type="submit">Authorize disclosure</button>
    </form>}
  </Section>;
}
function RevealForm({ grant, workflowId, busy, execute, requestId, finish }: {grant:Grant;workflowId:string;busy:boolean;execute:Execute;requestId:(key:string)=>string;finish:(key:string,cert:Certificate)=>void}) {
  const [units,setUnits]=useState(grant.unit_ids.join("\n"));
  return <form className="mt-3 space-y-2" onSubmit={e=>{
    e.preventDefault();void execute("Allocation revelation recorded.",async()=>{
      const selection=parseUnitIds(units);
      if(selection.some(u=>!grant.unit_ids.includes(u)))throw new Error("Select only units covered by this authorization.");
      if(!window.confirm(`Reveal ${selection.length} allocation(s) to your account? This disclosure will be recorded permanently.`))return "Revelation cancelled.";
      const key=`reveal:${workflowId}:${grant.id}:${JSON.stringify(selection)}`;
      const cert=await rpc("reveal_randomization_v1",{p_workflow_id:workflowId,p_event_id:requestId(key),p_grant_id:grant.id,p_unit_ids:selection});
      finish(key,cert as Certificate);setUnits(grant.unit_ids.filter(u=>!selection.includes(u)).join("\n"));
    });
  }}>
    <Field label="Units to reveal"><textarea className={inputClass} rows={Math.min(5,grant.unit_ids.length)} value={units} required onChange={e=>setUnits(e.target.value)}/></Field>
    <button className={primary} type="submit" disabled={busy||!units.trim()}>Reveal allocations</button>
  </form>;
}
function downloadCertificate(cert:Certificate) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(cert,null,2)+"\n"],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=`randomization-${cert.kind}-${cert.eventId}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadAllocationCsv(c: Extract<Certificate,{kind:"revelation"}>) {
  const url=URL.createObjectURL(new Blob([buildAllocationCsv(c)],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=`allocation-${c.eventId}.csv`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function CertificateView({ certificate:c,studyName,close,collectionIntegrated }: {certificate:Certificate;studyName:string;close:()=>void;collectionIntegrated:boolean}) {
  const view=useRef<HTMLElement>(null);
  useEffect(()=>{view.current?.scrollIntoView?.({block:"start"});},[c.eventId]);
  return <section ref={view} className={`${panel} print:mt-0 print:border-0 print:p-0`} aria-label="Randomization certificate">
    <h2 className="text-xl font-semibold">{c.kind==="assignment"?"Random Assignment Certificate":"Allocation Revelation Certificate"}</h2>
    <p className="mt-2">{studyName}</p>
    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2 [&_dt]:font-medium [&_dd]:break-all">
      <div><dt>Event ID</dt><dd>{c.eventId}</dd></div><div><dt>Study ID</dt><dd>{c.studyId}</dd></div><div><dt>Workflow ID</dt><dd>{c.workflowId}</dd></div><div><dt>Method and version</dt><dd>{METHOD_LABELS[c.method]} · Plan {c.planVersion}</dd></div><div><dt>Engine</dt><dd>{c.engineVersion}</dd></div><div><dt>Certificate schema</dt><dd>{c.schemaVersion}</dd></div><div><dt>Commitment (SHA-256)</dt><dd>{c.commitment}</dd></div>
      {c.kind==="assignment"?<><div><dt>Assigned at</dt><dd>{date(c.assignedAt)}</dd></div><div><dt>Assigned by (account ID)</dt><dd>{c.assignedBy}</dd></div></>:<><div><dt>Recipient (account ID)</dt><dd>{c.recipientId}</dd></div><div><dt>Authorization ID</dt><dd>{c.grantId}</dd></div><div><dt>Authorized at</dt><dd>{date(c.authorizedAt)}</dd></div><div><dt>Authorized by (account ID)</dt><dd>{c.authorizedBy}</dd></div><div><dt>Revealed at</dt><dd>{date(c.revealedAt)}</dd></div></>}
    </dl>
    <div className="mt-4 overflow-x-auto print:overflow-visible"><table className={tableClass}><thead><tr><th>Unit</th><th>Stratum</th>{c.kind==="revelation"&&<><th>Allocation</th><th>Assignment event and time</th><th>First revealed (system / recipient)</th></>}</tr></thead><tbody>
      {c.kind==="assignment"?c.units.map(u=><tr key={u.unitId}><td>{u.unitId}</td><td>{u.stratumId}</td></tr>):c.units.map(u=><tr key={u.unitId}><td>{u.unitId}</td><td>{u.stratumId}</td><td>{u.armId}</td><td className="break-all">{u.assignmentEventId}<br/>{date(u.assignedAt)}</td><td>{date(u.firstRevealedAt)}<br/>{date(u.recipientFirstRevealedAt)}</td></tr>)}
    </tbody></table></div>
    <p className={`${muted} mt-3`}>This record documents the server-recorded event, not actual human reading, external notification or trial conduct.</p>
    <div className="mt-4 flex flex-wrap gap-2 print:hidden"><button className={primary} onClick={()=>downloadCertificate(c)}>Download JSON</button>{collectionIntegrated&&c.kind==="revelation"&&<button className={secondary} onClick={()=>downloadAllocationCsv(c)}>Download authorized allocation CSV</button>}<button className={secondary} onClick={()=>window.print()}>Print / save PDF</button><button className={secondary} onClick={close}>Close certificate</button></div>
  </section>;
}
export function RandomizationWorkspace({studyId,studyName,userId,archived,capabilities,canManage,workflow,members,offsets,collectionIntegrated=false,enrollmentPlanning=false,choices,initialNotice,initialPlan,protocolReference,planProvenance}:Props) {
  const router=useRouter();const [busy,setBusy]=useState(false);const lock=useRef(false);
  const [notice,setNotice]=useState("");const [error,setError]=useState("");const [certificate,setCertificate]=useState<Certificate|null>(null);
  const [selectedUnits,setSelectedUnits]=useState("");const ids=useRef(new Map<string,string>());
  const can=(cap:Capability)=>capabilities.includes(cap);
  function requestId(key:string){const prior=ids.current.get(key);if(prior)return prior;const id=crypto.randomUUID();ids.current.set(key,id);return id;}
  function clear(key:string){ids.current.delete(key);}
  function finish(key:string,cert:Certificate){clear(key);setCertificate(cert);}
  const execute:Execute=async(message,work,refresh=true)=>{
    if(lock.current)return false;lock.current=true;setBusy(true);setNotice("");setError("");setCertificate(null);
    try{const cancelled=await work();if(typeof cancelled==="string"){setNotice(cancelled);return false;}setNotice(message);if(refresh)router.refresh();return true;}
    catch(e){setError(e instanceof Error?e.message:"Request could not be confirmed. Refresh before retrying.");return false;}
    finally{lock.current=false;setBusy(false);}
  };
  const label=(id:string)=>members.find(m=>m.userId===id)?.email??(id===userId?"You":id);
  function getCertificate(kind:"assignment"|"revelation",eventId:string){if(!workflow)return;void execute("Certificate retrieved.",async()=>{const data=await rpc("get_randomization_certificate_v1",{p_workflow_id:workflow.workflowId,p_event_id:eventId,p_kind:kind});setCertificate(data as Certificate);},false);}
  function revoke(grant:Grant){if(!workflow||!window.confirm("Revoke this authorization? Future retrieval will be blocked, but earlier disclosures cannot be undone."))return;void execute("Disclosure authorization revoked.",async()=>{await rpc("revoke_randomization_disclosure_v1",{p_workflow_id:workflow.workflowId,p_grant_id:grant.id});});}
  return <>
    <div className={certificate&&(certificate.kind==="assignment"?(can("randomization.assign")||can("randomization.review")):can("randomization.reveal"))?"print:hidden":""}>
      {(error||notice)&&<div className="sticky top-0 z-10 mt-4 space-y-2 rounded-lg bg-background">
        {error&&<p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        {notice&&<p role="status" className="rounded-lg border border-black/15 p-3 text-sm dark:border-white/20">{notice}</p>}
      </div>}
      <div className="mt-4 flex items-center justify-between gap-3"><span className={muted}>{archived?"Archived Study":!capabilities.length?"Randomization access not assigned":workflow?"Plan active":"Plan not activated"}</span><button className={linkClass} disabled={busy} onClick={()=>{setCertificate(null);router.refresh();}}>Refresh</button></div>
      {canManage&&!archived&&<PermissionEditor members={members} userId={userId} studyId={studyId} execute={execute} busy={busy}/>}
      {enrollmentPlanning&&!archived&&!collectionIntegrated&&<section className={panel}>
        <h2 className="font-semibold">Planning enrollment before assignment</h2>
        <p className="mt-2 text-sm">Standalone random assignment remains available. If the Study requires enrollment-linked assignment and is not already linked, activate the plan, then choose a root-unit enrollment assessment in Data collection and enable permanent enrollment linkage before the first assignment. Assignments then require a current eligible enrollment decision and its committed stratum. Once the first assignment is made, standalone plans cannot enable linkage.</p>
        <Link className="mt-2 inline-block underline text-sm" href={`/studies/${studyId}/collection#collection-tasks`} target="_blank" rel="noopener noreferrer">Review enrollment tasks (new tab)</Link>
      </section>}
      {!workflow&&!archived&&can("randomization.configure")&&<PlanEditor studyId={studyId} execute={execute} busy={busy} requestId={requestId} choices={choices} initialNotice={initialNotice} initialPlan={initialPlan} protocolReference={protocolReference}/>}
      {!workflow&&archived&&<p className={`${muted} mt-6`}>{!capabilities.length ? "Randomization access not assigned." : can("randomization.configure") ? "No randomization plan was activated. Restore the Study to configure a plan." : "No randomization plan is available in this archived Study."}</p>}
      {!workflow&&!archived&&capabilities.length>0&&!can("randomization.configure")&&<p className={`${muted} mt-6`}>Waiting for a member with configuration access to activate a plan.</p>}
      {workflow&&<>
        <Section title="Active randomization plan">
          <p className="font-medium">{METHOD_LABELS[workflow.method]}</p><p className={muted}>Plan {workflow.planVersion} · Activated {date(workflow.activatedAt)}</p>
          {workflow.strata&&<div className="overflow-x-auto"><table className={tableClass}><thead><tr><th>Stratum</th><th>Assigned</th><th>Capacity</th><th>Remaining</th></tr></thead><tbody>{workflow.strata.map(s=><tr key={s.id}><td>{s.id}</td><td>{s.assignedCount}</td><td>{s.capacity}</td><td>{s.capacity-s.assignedCount}</td></tr>)}</tbody></table></div>}
          <details className="text-sm"><summary className="cursor-pointer font-medium">Plan details</summary><p className="mt-2 break-all">Commitment: {workflow.commitment}</p><p className="mt-2">Engine: {workflow.engineVersion}</p>{workflow.plan&&<div className="mt-2 space-y-2"><p>Treatment arms: {workflow.plan.armIds.join(", ")}</p>{workflow.plan.method.kind!=="complete"&&<p>Ratio: {workflow.plan.method.ratio.join(":")}</p>}{workflow.plan.method.kind==="permuted-block"&&<p>Block sizes: {workflow.plan.method.blockSizes.join(", ")}</p>}{workflow.plan.method.kind==="complete"&&<div className="overflow-x-auto"><table className={tableClass}><thead><tr><th>Stratum</th>{workflow.plan.armIds.map(a=><th key={a}>{a}</th>)}</tr></thead><tbody>{workflow.plan.strata.map(s=><tr key={s.id}><td>{s.id}</td>{s.fixedCounts?.map((count,i)=><td key={i}>{count}</td>)}</tr>)}</tbody></table></div>}</div>}{workflow.plan&&can("randomization.configure")&&planProvenance&&<div className="mt-2 space-y-1"><p className="font-medium">Protocol initialization source</p><p>{planProvenance.source.kind==="committed"?`Committed version ${planProvenance.source.version}`:`Saved draft revision ${planProvenance.source.revision} (base version ${planProvenance.source.baseVersion})`}</p><p className="break-all">Assignment plan ID: {planProvenance.assignmentId}</p><p>Mapping: {planProvenance.mappingVersion}</p><ul className="list-disc pl-5">{mappedSummary(planProvenance.mapped).map((line,i)=><li key={i}>{line}</li>)}</ul><p className={muted}>Verified initialization values, not a statement of adherence to the Protocol.</p></div>}<p className={`${muted} mt-2`}>Concealed from ordinary research users; trusted infrastructure operators can access stored allocations. Study file encryption settings do not apply to this workflow.</p></details>
        </Section>
        {!archived&&can("randomization.assign")&&<AssignmentForm collectionIntegrated={collectionIntegrated} workflow={workflow} busy={busy} execute={execute} requestId={requestId} finish={finish}/>}
        {!archived&&can("randomization.release")&&<div id="release-form"><ReleaseForm workflow={workflow} members={members} selectedUnits={selectedUnits} setSelectedUnits={setSelectedUnits} execute={execute} busy={busy} requestId={requestId} clear={clear}/></div>}
        {(can("randomization.reveal")||can("randomization.release")||can("randomization.review"))&&<Section title="Disclosure authorizations">
          {!workflow.grants.length&&<p className={muted}>No authorizations on this page.</p>}
          {workflow.grants.map(g=><article key={g.id} className="rounded-lg border border-black/10 p-3 dark:border-white/15"><div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-medium break-all">{label(g.recipient_id)}</p><span className={muted}>{g.revoked_at?"Revoked":g.available?"Available":"Unavailable"}</span></div><p className={muted}>{date(g.authorized_at)} · {g.unit_ids.length} unit(s)</p>
            <details className="mt-2 text-sm"><summary className="cursor-pointer">View authorized IDs</summary><p className="mt-1 break-words">{g.unit_ids.join(", ")}</p><p className="mt-1 break-all">Authorization: {g.id}</p></details>
            {!archived&&g.available&&g.recipient_id===userId&&can("randomization.reveal")&&<RevealForm grant={g} workflowId={workflow.workflowId} busy={busy} execute={execute} requestId={requestId} finish={finish}/>}
            {can("randomization.release")&&!g.revoked_at&&<button className={`${secondary} mt-2`} disabled={busy} onClick={()=>revoke(g)}>Revoke authorization</button>}
          </article>)}<Pager kind="grants" offsets={offsets} count={workflow.grants.length}/>
        </Section>}
        {(can("randomization.assign")||can("randomization.release")||can("randomization.review"))&&<Section title="Assignment history">
          {!workflow.assignments.length&&<p className={muted}>No assignments on this page.</p>}
          {workflow.assignments.map(a=><article key={a.eventId} className="rounded-lg border border-black/10 p-3 dark:border-white/15"><p className="text-sm font-medium">{date(a.assignedAt)} · {a.units.length} unit(s)</p><p className={`${muted} break-all`}>Assigned by: {label(a.assignedBy)}</p><details className="mt-2 text-sm"><summary className="cursor-pointer">View assigned IDs</summary><p className="mt-1 break-words">{a.units.map(u=>`${u.unitId} (${u.stratumId})`).join(", ")}</p><p className="break-all">Event: {a.eventId}</p></details><div className="mt-3 flex flex-wrap gap-2">
            {(can("randomization.review")||can("randomization.assign")&&a.assignedBy===userId)&&<button className={secondary} disabled={busy} onClick={()=>getCertificate("assignment",a.eventId)}>View assignment certificate</button>}
            {!archived&&can("randomization.release")&&<button className={secondary} disabled={busy} onClick={()=>{setSelectedUnits(a.units.map(u=>u.unitId).join("\n"));document.getElementById("release-form")?.scrollIntoView?.();}}>Use batch for disclosure</button>}
          </div></article>)}<Pager kind="assignments" offsets={offsets} count={workflow.assignments.length}/>
        </Section>}
        {(can("randomization.reveal")||can("randomization.review"))&&<Section title="Revelation history">
          {!workflow.revelations.length&&<p className={muted}>No revelations on this page.</p>}
          {workflow.revelations.map(r=><article key={r.id} className="rounded-lg border border-black/10 p-3 dark:border-white/15"><p className="text-sm font-medium">{date(r.revealed_at)} · {r.unit_ids.length} unit(s)</p><p className={`${muted} break-all`}>Recipient: {label(r.recipient_id)}</p><details className="mt-2 text-sm"><summary className="cursor-pointer">View disclosed IDs</summary><p className="mt-1 break-words">{r.unit_ids.join(", ")}</p><p className="break-all">Event: {r.id}</p></details>{r.recipient_id===userId&&can("randomization.reveal")&&<button className={`${secondary} mt-3`} disabled={busy} onClick={()=>getCertificate("revelation",r.id)}>View revelation certificate</button>}</article>)}<Pager kind="revelations" offsets={offsets} count={workflow.revelations.length}/>
        </Section>}
      </>}
    </div>
    {certificate&&(certificate.kind==="assignment"?(can("randomization.assign")||can("randomization.review")):can("randomization.reveal"))&&<CertificateView collectionIntegrated={collectionIntegrated} certificate={certificate} studyName={studyName} close={()=>setCertificate(null)}/>}
  </>;
}
