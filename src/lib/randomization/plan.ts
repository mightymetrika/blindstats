/** Versioned, serializable design. No participant identifiers or allocation outcomes. */
export const RANDOMIZATION_ENGINE_VERSION = "blindstats.randomization.v1" as const;

// Operational limits, not statistical recommendations.
export const RANDOMIZATION_LIMITS = {
  arms: 32,
  strata: 1000,
  totalCapacity: 100_000,
  blockSize: 10_000,
  paddedBlockSlots: 1_000_000,
  identifierLength: 128,
} as const;

export type RandomizationMethod =
  | { readonly kind: "complete" }
  | { readonly kind: "independent"; readonly ratio: readonly number[] }
  | { readonly kind: "permuted-block"; readonly ratio: readonly number[]; readonly blockSizes: readonly number[] }
  | { readonly kind: "merged-block"; readonly ratio: readonly number[] };

export interface RandomizationStratum {
  readonly id: string;
  readonly capacity: number;
  /** In armIds order; required only for fixed-count complete randomization. */
  readonly fixedCounts?: readonly number[];
}

export interface RandomizationPlan {
  readonly engineVersion: typeof RANDOMIZATION_ENGINE_VERSION;
  readonly armIds: readonly string[];
  readonly method: RandomizationMethod;
  /** Use one explicit stratum for an unstratified design. */
  readonly strata: readonly RandomizationStratum[];
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new Error(`${field} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function fields(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new Error(`${field} contains unsupported fields.`);
  }
}

function array(value: unknown, min: number, max: number, field: string): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`${field} must contain ${min} to ${max} entries.`);
  }
  return Array.from(value);
}

function integer(value: unknown, min: number, max: number, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${field} must be an integer from ${min} to ${max}.`);
  }
  return value;
}

function identifier(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0 ||
      value.length > RANDOMIZATION_LIMITS.identifierLength || value !== value.trim() ||
      Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) {
    throw new Error(`${field} must be a nonempty, trimmed identifier without control characters (max 128 characters).`);
  }
  return value;
}

function unique<T>(values: readonly T[], field: string): void {
  if (new Set(values).size !== values.length) throw new Error(`${field} must be unique.`);
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** Validate untrusted JSON and return a detached, normalized v1 plan. Never generates randomness. */
export function validateRandomizationPlan(input: unknown): RandomizationPlan {
  const plan = record(input, "Plan");
  fields(plan, ["engineVersion", "armIds", "method", "strata"], "Plan");
  if (plan.engineVersion !== RANDOMIZATION_ENGINE_VERSION) throw new Error("Unsupported randomization engine version.");
  const armIds = array(plan.armIds, 2, RANDOMIZATION_LIMITS.arms, "Treatment arms")
    .map((value) => identifier(value, "Treatment arm ID"));
  unique(armIds, "Treatment arm IDs");

  const rawMethod = record(plan.method, "Method");
  let method: RandomizationMethod;
  switch (rawMethod.kind) {
    case "complete":
      fields(rawMethod, ["kind"], "Complete randomization method");
      method = { kind: "complete" };
      break;
    case "independent":
    case "permuted-block":
    case "merged-block": {
      fields(rawMethod, rawMethod.kind === "permuted-block" ? ["kind", "ratio", "blockSizes"] : ["kind", "ratio"], "Method");
      const ratio = array(rawMethod.ratio, armIds.length, armIds.length, "Allocation ratio")
        .map((value) => integer(value, 1, RANDOMIZATION_LIMITS.blockSize, "Ratio entry"));
      const ratioSum = sum(ratio);
      if (ratioSum > RANDOMIZATION_LIMITS.blockSize) throw new Error("Allocation ratio sum exceeds 10000.");
      if (rawMethod.kind === "permuted-block") {
        const blockSizes = array(rawMethod.blockSizes, 1, 100, "Block sizes")
          .map((value) => integer(value, ratioSum, RANDOMIZATION_LIMITS.blockSize, "Block size"));
        unique(blockSizes, "Block sizes");
        if (blockSizes.some((size) => size % ratioSum !== 0)) {
          throw new Error("Each block size must be a multiple of the allocation ratio sum.");
        }
        method = { kind: "permuted-block", ratio, blockSizes: blockSizes.sort((a, b) => a - b) };
      } else {
        // In particular MBR uses the literal supplied ratio to determine the basis block size.
        method = { kind: rawMethod.kind, ratio };
      }
      break;
    }
    default:
      throw new Error("Unsupported randomization method.");
  }

  let totalCapacity = 0;
  let paddedBlockSlots = 0;
  const strata = array(plan.strata, 1, RANDOMIZATION_LIMITS.strata, "Strata").map((value): RandomizationStratum => {
    const stratum = record(value, "Stratum");
    fields(stratum, method.kind === "complete" ? ["id", "capacity", "fixedCounts"] : ["id", "capacity"], "Stratum");
    const id = identifier(stratum.id, "Stratum ID");
    const capacity = integer(stratum.capacity, 1, RANDOMIZATION_LIMITS.totalCapacity, "Stratum capacity");
    totalCapacity += capacity;
    if (totalCapacity > RANDOMIZATION_LIMITS.totalCapacity) throw new Error("Total capacity exceeds 100000.");
    // Bound worst-case full-block work even with many tiny strata and large blocks.
    if (method.kind === "merged-block") {
      const size = sum(method.ratio);
      paddedBlockSlots += 2 * Math.ceil(capacity / size) * size;
    } else if (method.kind === "permuted-block") {
      const maxSize = method.blockSizes[method.blockSizes.length - 1];
      paddedBlockSlots += method.blockSizes.length === 1
        ? Math.ceil(capacity / maxSize) * maxSize
        : capacity + maxSize - 1;
    }
    if (paddedBlockSlots > RANDOMIZATION_LIMITS.paddedBlockSlots) {
      throw new Error("Total padded block generation exceeds 1000000 slots.");
    }
    if (method.kind === "complete") {
      const fixedCounts = array(stratum.fixedCounts, armIds.length, armIds.length, "Fixed counts")
        .map((count) => integer(count, 0, capacity, "Fixed count"));
      if (sum(fixedCounts) !== capacity) throw new Error("Fixed counts must sum to the stratum capacity.");
      return { id, capacity, fixedCounts };
    }
    return { id, capacity };
  });
  unique(strata.map((stratum) => stratum.id), "Stratum IDs");
  return { engineVersion: RANDOMIZATION_ENGINE_VERSION, armIds, method, strata };
}
