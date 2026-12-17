import type { Entry } from "@/lib/protocol/structured";
import { durationFields, durationKeys, modes, units } from "@/lib/protocol/phase-duration";

type Values = Entry["values"];
const input = "w-full min-w-0 rounded-lg border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";
export function PhaseDuration({ values, disabled, onChange }: {
  values: Values; disabled: boolean; onChange: (next: Values) => void;
}) {
  const mode = String(values.durationMode ?? "");
  function update(key: string, value: string | number) {
    const next = { ...values };
    if (value === "") delete next[key];
    else next[key] = value;
    onChange(next);
  }
  function selectMode(nextMode: string) {
    const next = { ...values };
    const keep = nextMode ? ["durationUnit", "durationMode", ...durationKeys(nextMode)] : [];
    const removed = Object.keys(durationFields).filter(k => k !== "durationMode" && !keep.includes(k) && Object.hasOwn(next,k));
    if (removed.length && !window.confirm("Clear these draft fields? " + removed.map(k => durationFields[k].label).join(", "))) return;
    removed.forEach(k => delete next[k]);
    if (nextMode) next.durationMode = nextMode;
    else delete next.durationMode;
    onChange(next);
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-2 text-sm">
    <legend className="font-medium">Planned duration (optional)</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1">Duration specification
        <select className={input} value={mode} onChange={e => selectMode(e.target.value)}>
          <option value="">Unspecified</option>
          {modes.map(m => <option key={m}>{m}</option>)}
        </select>
      </label>
      {mode && <label className="grid gap-1">Time unit
        <select className={input} value={String(values.durationUnit ?? "")} onChange={e => update("durationUnit", e.target.value)}>
          <option value="">Choose a unit</option>
          {units.map(u => <option key={u}>{u}</option>)}
        </select>
      </label>}
      {durationKeys(mode).map(k => <label key={k} className="grid gap-1">{durationFields[k].label}{k === "plannedDefault" && " (optional)"}
        <input type="number" step="any" className={input} value={String(values[k] ?? "")}
          onChange={e => update(k,e.target.value === "" ? "" : e.target.valueAsNumber)}/>
      </label>)}
    </div>
    {mode && mode !== "Fixed" && <p className="text-xs text-black/65 dark:text-white/65">Leave the default blank when the duration is decided individually.</p>}
  </fieldset>;
}
