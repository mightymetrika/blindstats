import type { Entry } from "./structured";
import type { FieldSpec } from "./structured-spec";

export const modes = ["Fixed", "Range", "Minimum only", "Maximum only"];
export const units = ["Minutes", "Hours", "Days", "Weeks", "Months", "Years"];
export const durationFields: Record<string, FieldSpec> = {
  durationMode: { label: "Duration specification", type: "choice", options: modes },
  durationUnit: { label: "Time unit", type: "choice", options: units },
  duration: { label: "Fixed duration", type: "number" },
  minimum: { label: "Minimum duration", type: "number" },
  maximum: { label: "Maximum duration", type: "number" },
  plannedDefault: { label: "Planned default", type: "number" },
};

export function durationKeys(mode: unknown): string[] {
  switch (mode) {
    case "Fixed": return ["duration"];
    case "Range": return ["minimum", "maximum", "plannedDefault"];
    case "Minimum only": return ["minimum", "plannedDefault"];
    case "Maximum only": return ["maximum", "plannedDefault"];
    default: return [];
  }
}

// Never infer a default or interpret timing prose as a scheduling rule.
export function durationError(v: Entry["values"]): string | null {
  const present = Object.keys(durationFields).filter(k => Object.hasOwn(v, k));
  if (!present.length) return null;
  const keys = durationKeys(v.durationMode);
  if (!keys.length) return "Choose a duration specification.";
  if (typeof v.durationUnit !== "string" || !units.includes(v.durationUnit)) return "Choose a time unit.";
  if (present.some(k => !["durationMode", "durationUnit", ...keys].includes(k))) return "Check the duration specification.";
  for (const k of keys) {
    const n = v[k];
    if (k === "plannedDefault" && !Object.hasOwn(v,k)) continue;
    if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > 1e12)
      return durationFields[k].label + " must be positive and at most 1 trillion.";
  }
  if (Number(v.minimum) > Number(v.maximum)) return "Minimum duration exceeds the maximum.";
  if (Number(v.plannedDefault) < Number(v.minimum) || Number(v.plannedDefault) > Number(v.maximum))
    return "The planned default must be within the specified limits.";
  return null;
}
