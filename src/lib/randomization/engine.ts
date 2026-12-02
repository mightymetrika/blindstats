import { validateRandomizationPlan, type RandomizationPlan } from "./plan";

/** Must return an unbiased integer in [0, maxExclusive). Inject only in tests or trusted server code. */
export type RandomInteger = (maxExclusive: number) => number;

export interface ConcealedSequence {
  readonly stratumId: string;
  /** Array index 0 corresponds to allocation position 1. Never serialize to research clients. */
  readonly armIds: readonly string[];
}

export interface ConcealedRandomization {
  readonly plan: RandomizationPlan;
  readonly sequences: readonly ConcealedSequence[];
}

function checkedSource(source: RandomInteger): RandomInteger {
  return (bound) => {
    const draw = source(bound);
    if (!Number.isSafeInteger(draw) || draw < 0 || draw >= bound) {
      throw new Error("Random integer source returned an invalid value.");
    }
    return draw;
  };
}

function expand(arms: readonly string[], counts: readonly number[]): string[] {
  const values: string[] = [];
  arms.forEach((arm, index) => {
    for (let count = 0; count < counts[index]; count += 1) values.push(arm);
  });
  return values;
}

function shuffle(values: string[], draw: RandomInteger): string[] {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = draw(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function permutedBlocks(arms: readonly string[], ratio: readonly number[], sizes: readonly number[], n: number, draw: RandomInteger): string[] {
  const baseSize = ratio.reduce((sum, value) => sum + value, 0);
  const result: string[] = [];
  while (result.length < n) {
    // Sample independently, uniformly over the configured sizes, not over assignments.
    const size = sizes.length === 1 ? sizes[0] : sizes[draw(sizes.length)];
    const counts = ratio.map((value) => value * (size / baseSize));
    const block = shuffle(expand(arms, counts), draw);
    // Generate the full final block before taking its prefix; no forced final balance.
    for (const arm of block) {
      if (result.length === n) break;
      result.push(arm);
    }
  }
  return result;
}

function independent(arms: readonly string[], ratio: readonly number[], n: number, draw: RandomInteger): string[] {
  const tickets = expand(arms, ratio);
  return Array.from({ length: n }, () => tickets[draw(tickets.length)]);
}

function mergedBlocks(arms: readonly string[], ratio: readonly number[], n: number, draw: RandomInteger): string[] {
  // Independent implementation of van der Pas (2019), DOI 10.1177/1740774519827957.
  const size = ratio.reduce((sum, value) => sum + value, 0);
  const basis = [
    permutedBlocks(arms, ratio, [size], n, draw),
    permutedBlocks(arms, ratio, [size], n, draw),
  ];
  const next = [0, 0];
  return Array.from({ length: n }, () => {
    const lane = draw(2);
    return basis[lane][next[lane]++];
  });
}

/**
 * Statistical generation only. No enrollment, assignment, disclosure or persistence.
 * The full plan is validated before any draw. Production callers must use server.ts.
 */
export function generateConcealedRandomization(input: unknown, source: RandomInteger): ConcealedRandomization {
  const plan = validateRandomizationPlan(input);
  const draw = checkedSource(source);
  const { armIds, method } = plan;
  const sequences = plan.strata.map((stratum): ConcealedSequence => {
    let allocation: string[];
    switch (method.kind) {
      case "complete":
        // validateRandomizationPlan requires fixed counts for this method.
        if (!stratum.fixedCounts) throw new Error("Fixed counts are required.");
        allocation = shuffle(expand(armIds, stratum.fixedCounts), draw);
        break;
      case "independent":
        allocation = independent(armIds, method.ratio, stratum.capacity, draw);
        break;
      case "permuted-block":
        allocation = permutedBlocks(armIds, method.ratio, method.blockSizes, stratum.capacity, draw);
        break;
      case "merged-block":
        allocation = mergedBlocks(armIds, method.ratio, stratum.capacity, draw);
        break;
    }
    return { stratumId: stratum.id, armIds: allocation };
  });
  return { plan, sequences };
}
