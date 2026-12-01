import { validateDataset, type DatasetCell, type ResearchDataset } from "../../datasets/types";
import { generateNeutralLabels } from "../labels";
import { secureShuffle } from "../mapping";

export type VariableReference = { datasetId: string; variableId: string };
export type MappingGroupInput = { members: VariableReference[] };
export type MappingGroup = MappingGroupInput & { groupId: string; categoryCount: number };
export type Category = Exclude<DatasetCell, null>;
export type ReleasedGroup = { groupId: string; mapping: { original: Category; blinded: string }[] };
export type IdentifiedDataset = { datasetId: string; dataset: ResearchDataset; includeWithoutBlinding?: boolean };

/** Shared, nonrandom preflight for UI and transformation. */
export function inspectMappingGroup(sources: ReadonlyMap<string, ResearchDataset>, group: MappingGroupInput) {
  if (!group.members.length) throw new Error("A mapping group cannot be empty.");
  const categories = new Set<Category>();
  const types = new Set<string>();
  const observations: Set<Category>[] = [];
  const members = group.members.map(({ datasetId, variableId }) => {
    const dataset = sources.get(datasetId);
    const column = dataset?.variables.findIndex((v) => v.id === variableId) ?? -1;
    if (!dataset || column < 0) throw new Error("Unknown dataset or variable in mapping group.");
    const observed = new Set<Category>();
    for (const row of dataset.rows) {
      const value = row[column];
      if (value === null) continue;
      if (typeof value === "string" && !value.trim()) throw new Error("Blank selected categories must be recoded as missing explicitly.");
      categories.add(value);
      observed.add(value);
      types.add(typeof value);
    }
    observations.push(observed);
    return { datasetId, variableId, column };
  });
  if (types.size > 1) throw new Error("Linked variables require a single compatible nonmissing cell type.");
  if (categories.size < 2) throw new Error("A mapping group requires at least two distinct nonmissing categories.");
  // Different category subsets are legitimate (e.g. site-specific data).
  // Warn, rather than reject, if a nonempty member shares no observed code
  // with any other member. Semantic equivalence remains a human decision.
  const frequencies = new Map<Category, number>();
  for (const observed of observations) for (const value of observed) frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
  const disjoint = observations.length > 1 && observations.some(observed => observed.size > 0 && ![...observed].some(value => (frequencies.get(value) ?? 0) > 1));
  return { categories, members, disjoint };
}

/** One explicit group per selected variable; unlinked variables have singleton groups. */
export function blindDatasets(inputs: readonly IdentifiedDataset[], groups: readonly MappingGroupInput[]) {
  if (!inputs.length || !groups.length) throw new Error("Select datasets and mapping groups.");
  const sources = new Map<string, ResearchDataset>();
  for (const { datasetId, dataset } of inputs) {
    if (!datasetId.trim() || sources.has(datasetId)) throw new Error("Dataset IDs must be unique.");
    validateDataset(dataset);
    sources.set(datasetId, dataset);
  }
  const outputs = new Map(inputs.map(({ datasetId, dataset }) => [datasetId, {
    variables: dataset.variables.map((v) => ({ ...v })), rows: dataset.rows.map((row) => [...row]),
  }]));
  const seen = new Set<string>();
  const usedDatasets = new Set<string>();
  const metadata: MappingGroup[] = [];
  const released: ReleasedGroup[] = [];
  for (const [index, group] of groups.entries()) {
    if (!group.members.length) throw new Error("A mapping group cannot be empty.");
    const { categories, members } = inspectMappingGroup(sources, group);
    for (const { datasetId, variableId } of members) {
      const key = JSON.stringify([datasetId, variableId]);
      if (seen.has(key)) throw new Error("A variable may belong to only one mapping group.");
      seen.add(key);
      usedDatasets.add(datasetId);
    }
    const labels = secureShuffle(generateNeutralLabels(categories.size));
    const mapping = [...categories].map((original, i) => ({ original, blinded: labels[i] }));
    const lookup = new Map(mapping.map(({ original, blinded }) => [original, blinded]));
    for (const { datasetId, column } of members) {
      const source = sources.get(datasetId)!;
      const output = outputs.get(datasetId)!;
      source.rows.forEach((row, rowIndex) => {
        const value = row[column];
        output.rows[rowIndex][column] = value === null ? null : lookup.get(value)!;
      });
    }
    const groupId = `g${index + 1}`;
    metadata.push({ groupId, members: members.map(({ datasetId, variableId }) => ({ datasetId, variableId })), categoryCount: categories.size });
    released.push({ groupId, mapping });
  }
  for (const input of inputs) {
    if (!usedDatasets.has(input.datasetId) && !input.includeWithoutBlinding) throw new Error("Each blinded dataset requires a selected variable or explicit inclusion without blinding.");
    if (usedDatasets.has(input.datasetId) && input.includeWithoutBlinding) throw new Error("A dataset cannot be both blinded and marked unchanged.");
  }
  return { outputs, groups: metadata, released };
}
