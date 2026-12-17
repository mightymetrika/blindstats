import type { CollectionNames } from "@/lib/protocol/collection-names";
import type { Entry } from "@/lib/protocol/structured";

export function CollectionNameChoices({ options, kind, records, disabled, onAdd }: {
  options?: CollectionNames;
  kind: string;
  records: Entry[];
  disabled: boolean;
  onAdd: (name: string) => void;
}) {
  if (!options || (kind !== "unit" && kind !== "occasion" && kind !== "instrument")) return null;
  const { names, limited } = options[kind];
  const used = new Set(records.filter(r => r.kind === kind).map(r => r.name.trim()));
  const available = names.filter(name => !used.has(name));
  if (!available.length && !limited) return null;
  const source = kind === "unit" ? "Registered unit types" :
    kind === "occasion" ? "Collection occasions" : "Published instrument titles";
  const choice = (name: string) => (
    <button type="button" key={name} aria-label={"Add name " + name} disabled={disabled || records.length >= 100}
      className="max-w-full rounded-lg border border-black/15 px-3 py-1.5 text-left text-sm [overflow-wrap:anywhere] disabled:opacity-40 dark:border-white/20"
      onClick={() => onAdd(name)}>
      <span aria-hidden="true">+ </span><bdi>{name}</bdi>
    </button>
  );
  return (
    <div role="group" aria-label={source} className="grid gap-2">
      <p className="text-sm font-medium">{source}</p>
      {available.length > 0 && <>
        <p className="text-xs text-black/65 dark:text-white/65">
          Add a name to this draft. Saved names are visible to Protocol readers and included in exports.
        </p>
        <div className="flex flex-wrap gap-2">{available.slice(0, 4).map(choice)}</div>
        {available.length > 4 && <details>
          <summary className="cursor-pointer text-sm underline underline-offset-4">More names ({available.length - 4})</summary>
          <div className="mt-2 flex max-h-56 flex-wrap gap-2 overflow-y-auto p-1">{available.slice(4).map(choice)}</div>
        </details>}
      </>}
      {limited && <p className="text-xs">Suggestions cover the first 100 names. You can still enter another name manually.</p>}
    </div>
  );
}
