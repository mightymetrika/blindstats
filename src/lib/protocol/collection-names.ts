import type { Workspace } from "./model";

export type CollectionNames = Record<"unit" | "occasion" | "instrument", {
  names: string[];
  limited: boolean;
}>;

export function canSuggestNames(w: Workspace) {
  return w.admin === true && w.edit === true && w.archived === false &&
    w.protection === "managed_at_rest_v1";
}

// Keep authoring options separate from the draft, observations and export payload.
export function collectionNames(raw: unknown): CollectionNames | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const data = raw as Record<string, unknown>;
  if (Object.keys(data).length !== 3) return;
  function mapNames(key: keyof CollectionNames, max: number) {
    const values = data[key];
    if (!Array.isArray(values) || values.length > 101) return;
    const names = new Set<string>();
    for (const value of values.slice(0, 100)) {
      if (typeof value !== "string") return;
      const name = value.trim();
      if (name && name.length <= max && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) names.add(name);
    }
    return { names: [...names], limited: values.length > 100 };
  }
  const unit = mapNames("unit",80);
  const occasion = mapNames("occasion",120);
  const instrument = mapNames("instrument",200);
  if (unit && occasion && instrument) return {unit,occasion,instrument};
}
