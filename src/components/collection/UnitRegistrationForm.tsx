"use client";
import type { Unit } from "@/lib/collection/model";
import type { CollectionProtocolDefaults } from "@/lib/collection/protocol-defaults";
import { button, field } from "./InstrumentEditor";
import { ProtocolRecommendations } from "./ProtocolRecommendations";

// Both entry points use the same inputs and explicit registration action.
export function UnitRegistrationForm({ researchId, unitType, parent, busy, recommendations, onResearchId, onUnitType, onClearParent, onRegister }: {
  researchId: string; unitType: string; parent: Unit | null; busy: boolean;
  recommendations?: CollectionProtocolDefaults | null;
  onResearchId: (value: string) => void; onUnitType: (value: string) => void;
  onClearParent: () => void; onRegister: () => void;
}) {
  return <form className="mt-3 grid gap-3" onSubmit={e => { e.preventDefault(); if (!busy) onRegister(); }}>
    <div className="grid items-start gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Pseudonymous research ID<input className={field} value={researchId} required maxLength={128} onChange={e => onResearchId(e.target.value)}/></label><div className="grid gap-1"><label className="grid gap-1 text-sm">Unit type<input className={field} value={unitType} required maxLength={80} placeholder="e.g. participant, school, specimen" onChange={e => onUnitType(e.target.value)}/></label><ProtocolRecommendations target="unit type" values={recommendations?.unitTypes} source={recommendations?.source} disabled={busy} onSelect={onUnitType}/></div></div>
    <p className="text-sm">Parent unit: {parent?.research_id ?? "None"} {parent && <button type="button" className="underline" onClick={onClearParent}>Clear</button>}</p>
    <div><button className={button} disabled={busy}>Register research unit</button></div>
  </form>;
}
