"use client";
import type { CollectionProtocolSource } from "@/lib/collection/protocol-defaults";

// Keep the same ordinary text field and recommendation control in every new-entry
// form. Selecting a recommendation is only a local edit, never a save action.
export function ProtocolRecommendations({ target, values = [], source, disabled, onSelect }: {
  target: string;
  values?: readonly string[];
  source?: CollectionProtocolSource;
  disabled?: boolean;
  onSelect: (value: string) => void;
}) {
  const available = !!source && values.length > 0;
  const description = source?.kind === "committed" ? `Protocol version ${source.version}`
    : source?.kind === "draft" ? `Saved Protocol draft · Revision ${source.revision}` : "";
  return <label className="grid gap-1 text-xs text-black/60 dark:text-white/60">
    <span>Protocol recommendations{available ? ` · ${description}` : ""}</span>
    <select aria-label={`Protocol recommendations for ${target}`} className="w-full rounded-lg border border-black/15 bg-transparent px-2 py-1.5 text-sm text-foreground dark:border-white/20 disabled:opacity-60" value="" disabled={disabled || !available} onChange={e => { if (available && values.includes(e.target.value)) onSelect(e.target.value); }}>
      <option value="">{available ? "Choose a recommendation…" : "No recommendations available"}</option>
      {available && values.map(value => <option key={value} value={value}>{value}</option>)}
    </select>
  </label>;
}
