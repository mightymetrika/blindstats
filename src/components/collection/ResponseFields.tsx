"use client";
import { answerFor, MISSING_REASONS, type Answer, type Answers, type Definition, type MissingReason } from "@/lib/collection/model";
const field = "w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20";
export function ResponseFields({ definition, answers, onChange, disabled = false }: { definition: Definition; answers: Answers; onChange: (next: Answers) => void; disabled?: boolean }) {
  function put(id: string, answer?: Answer) { const next = { ...answers }; if (answer) next[id] = answer; else delete next[id]; onChange(next); }
  return <fieldset className="mt-4 grid gap-4" disabled={disabled}>
    {definition.items.map(item => {
      const a = answerFor(answers, item.id), value = a?.state === "observed" ? a.value : undefined;
      return <fieldset key={item.id} className="grid gap-2 rounded-lg border border-black/10 p-3 dark:border-white/15">
        <legend className="px-1 text-sm font-medium">{item.label} <span className="font-normal text-black/55 dark:text-white/55">({item.id})</span></legend>
        <label className="text-sm">Response state<select className={field} value={a?.state === "missing" ? a.reason : "observed"} onChange={e => { if (e.target.value === "observed") put(item.id); else put(item.id, { state: "missing", reason: e.target.value as MissingReason }); }}><option value="observed">Enter observed value</option>{MISSING_REASONS.map(r => <option key={r} value={r}>{r.replaceAll("_", " ")}</option>)}</select></label>
        {a?.state !== "missing" && (item.type === "multiple_choice" ? <div className="grid gap-1">{item.options?.map(o => <label key={o.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Array.isArray(value) && value.includes(o.id)} onChange={e => { const selected = Array.isArray(value) ? value : []; put(item.id, { state: "observed", value: e.target.checked ? [...selected, o.id] : selected.filter(v => v !== o.id) }); }}/>{o.label}</label>)}</div> : item.type === "single_choice" ? <label className="text-sm">Observed value<select className={field} value={typeof value === "string" ? value : ""} onChange={e => put(item.id, e.target.value ? { state: "observed", value: e.target.value } : undefined)}><option value="">Select an option</option>{item.options?.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label> : item.type === "text" ? <label className="text-sm">Observed value<textarea className={field} rows={2} maxLength={4000} value={typeof value === "string" ? value : ""} onChange={e => put(item.id, e.target.value ? { state: "observed", value: e.target.value } : undefined)}/></label> : <label className="text-sm">Observed value<input className={field} type={item.type === "date" ? "date" : "number"} step={item.type === "decimal" ? "any" : 1} value={typeof value === "number" || typeof value === "string" ? value : ""} onChange={e => put(item.id, !e.target.value ? undefined : { state: "observed", value: item.type === "date" ? e.target.value : Number(e.target.value) })}/></label>)}
      </fieldset>;
    })}
  </fieldset>;
}
