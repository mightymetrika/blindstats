import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { generateConcealedRandomization, type RandomInteger } from "./engine";
import { RANDOMIZATION_ENGINE_VERSION, validateRandomizationPlan, type RandomizationMethod, type RandomizationPlan, type RandomizationStratum } from "./plan";
import { generateSecureRandomization } from "./server";

function plan(method: RandomizationMethod, capacity = 10, armIds = ["A", "B"], strata?: RandomizationStratum[]): RandomizationPlan {
  return { engineVersion: RANDOMIZATION_ENGINE_VERSION, armIds, method, strata: strata ?? [{ id: "all", capacity }] };
}

function scripted(values: readonly number[]): { draw: RandomInteger; done: () => void } {
  let index = 0;
  return {
    draw: (bound) => {
      assert.ok(index < values.length, "Unexpected random draw");
      const value = values[index++];
      assert.ok(value >= 0 && value < bound, "Invalid scripted draw");
      return value;
    },
    done: () => assert.equal(index, values.length, "Unused scripted draws"),
  };
}

// Test-only deterministic xorshift32. Rejection avoids bounded-integer modulo bias.
function seeded(seed: number): RandomInteger {
  let state = seed >>> 0;
  assert.notEqual(state, 0);
  return (bound) => {
    const limit = Math.floor(0x1_0000_0000 / bound) * bound;
    do {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      state >>>= 0;
    } while (state >= limit);
    return state % bound;
  };
}

function seq(input: RandomizationPlan, draw: RandomInteger): readonly string[] {
  return generateConcealedRandomization(input, draw).sequences[0].armIds;
}

function counts(values: readonly string[], arms: readonly string[]): number[] {
  return arms.map((arm) => values.filter((value) => value === arm).length);
}

const mbr: RandomizationMethod = { kind: "merged-block", ratio: [1, 1] };
const pbr: RandomizationMethod = { kind: "permuted-block", ratio: [1, 1], blockSizes: [4] };
const iid: RandomizationMethod = { kind: "independent", ratio: [1, 1] };

function assertPrefixBound(values: readonly string[], ratio: readonly number[], arms: readonly string[], lanes: number, multiplier = 1): void {
  // For a single block prefix, -r_i(R-r_i) <= R*C_i - r_i*t <= r_i(R-r_i).
  // Add the deviations of independent basis prefixes (or scale for a larger PBR block).
  const R = ratio.reduce((a, b) => a + b, 0);
  const totals = arms.map(() => 0);
  values.forEach((arm, index) => {
    const position = arms.indexOf(arm);
    assert.ok(position >= 0);
    totals[position]++;
    totals.forEach((total, i) => {
      assert.ok(Math.abs(R * total - ratio[i] * (index + 1)) <= lanes * multiplier * ratio[i] * (R - ratio[i]));
    });
  });
}

describe("randomization plan validation", () => {
  it("returns a detached plan, preserves literal ratio and sorts block sizes", () => {
    const original = plan({ kind: "permuted-block", ratio: [2, 2], blockSizes: [8, 4] });
    const snapshot = JSON.stringify(original);
    const validated = validateRandomizationPlan(original);
    assert.deepEqual(validated.method, { kind: "permuted-block", ratio: [2, 2], blockSizes: [4, 8] });
    assert.equal(JSON.stringify(original), snapshot);
    assert.notEqual(validated.armIds, original.armIds);
    assert.notEqual(validated.strata[0], original.strata[0]);
  });

  const valid = plan(mbr);
  const invalid: [string, unknown][] = [
    ["null", null], ["wrong version", { ...valid, engineVersion: "v2" }],
    ["unknown method", { ...valid, method: { kind: "adaptive" } }],
    ["one arm", { ...valid, armIds: ["A"] }], ["duplicate arm", { ...valid, armIds: ["A", "A"] }],
    ["blank arm", { ...valid, armIds: ["A", " "] }], ["untrimmed arm", { ...valid, armIds: ["A", " B"] }],
    ["control character", { ...valid, armIds: ["A", "B\nC"] }], ["sparse arms", { ...valid, armIds: Array(2) }],
    ["ratio length", plan({ kind: "merged-block", ratio: [1] })],
    ["zero ratio", plan({ kind: "independent", ratio: [1, 0] })],
    ["fractional ratio", plan({ kind: "merged-block", ratio: [1, 1.5] })],
    ["excess ratio", plan({ kind: "merged-block", ratio: [10000, 1] })],
    ["nonfinite ratio", plan({ kind: "merged-block", ratio: [1, Infinity] })],
    ["empty block sizes", plan({ kind: "permuted-block", ratio: [1, 1], blockSizes: [] })],
    ["incompatible block size", plan({ kind: "permuted-block", ratio: [1, 2], blockSizes: [4] })],
    ["duplicate block sizes", plan({ kind: "permuted-block", ratio: [1, 1], blockSizes: [4, 4] })],
    ["zero capacity", plan(mbr, 0)], ["fractional capacity", plan(mbr, 1.5)],
    ["missing strata", { ...valid, strata: [] }],
    ["duplicate strata", plan(mbr, 10, ["A", "B"], [{ id: "x", capacity: 4 }, { id: "x", capacity: 5 }])],
    ["total capacity limit", plan(mbr, 10, ["A", "B"], [{ id: "x", capacity: 100000 }, { id: "y", capacity: 1 }])],
    ["padded block work limit", plan({ kind: "merged-block", ratio: [5000, 5000] }, 1, ["A", "B"], Array.from({ length: 51 }, (_, i) => ({ id: `s${i}`, capacity: 1 })))],
    ["missing counts", plan({ kind: "complete" })],
    ["count mismatch", plan({ kind: "complete" }, 10, ["A", "B"], [{ id: "x", capacity: 10, fixedCounts: [3, 6] }])],
    ["negative counts", plan({ kind: "complete" }, 10, ["A", "B"], [{ id: "x", capacity: 10, fixedCounts: [-1, 11] }])],
    ["extraneous counts", plan(mbr, 10, ["A", "B"], [{ id: "x", capacity: 10, fixedCounts: [5, 5] }])],
    ["extraneous seed", { ...valid, seed: 3 }], ["extraneous method option", { ...valid, method: { ...mbr, blockSizes: [4] } }],
  ];
  for (const [name, input] of invalid) {
    it(`rejects ${name} before consuming randomness`, () => {
      let draws = 0;
      assert.throws(() => generateConcealedRandomization(input, () => { draws++; return 0; }));
      assert.equal(draws, 0);
    });
  }
  it("validates every stratum before generating the first sequence", () => {
    let draws = 0;
    const input = plan(mbr, 10, ["A", "B"], [{ id: "good", capacity: 10 }, { id: "bad", capacity: -1 }]);
    assert.throws(() => generateConcealedRandomization(input, () => { draws++; return 0; }));
    assert.equal(draws, 0);
  });
  it("rejects malformed RNG results", () => {
    for (const draw of [-1, 2, NaN, 0.5, Infinity]) assert.throws(() => seq(plan(iid, 1), () => draw), /Random integer source/);
  });
});

describe("complete and independent randomization", () => {
  it("preserves exact fixed counts including explicit zero counts", () => {
    const input = plan({ kind: "complete" }, 10, ["A", "B", "C"], [{ id: "one", capacity: 10, fixedCounts: [2, 0, 8] }, { id: "two", capacity: 3, fixedCounts: [1, 1, 1] }]);
    const result = generateConcealedRandomization(input, seeded(123));
    assert.deepEqual(result.sequences.map((s) => counts(s.armIds, input.armIds)), [[2, 0, 8], [1, 1, 1]]);
    assert.deepEqual(result.sequences.map((s) => s.stratumId), ["one", "two"]);
  });
  it("enumerates all equally likely fixed-count permutations for 2:1", () => {
    const input = plan({ kind: "complete" }, 3, ["A", "B"], [{ id: "all", capacity: 3, fixedCounts: [2, 1] }]);
    const frequencies = new Map<string, number>();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const r = scripted([i, j]); const key = seq(input, r.draw).join(""); r.done();
      frequencies.set(key, (frequencies.get(key) ?? 0) + 1);
    }
    assert.deepEqual([...frequencies.entries()].sort(), [["AAB", 2], ["ABA", 2], ["BAA", 2]]);
  });
  it("uses independent integer-weighted draws without enforcing final counts", () => {
    const r = scripted([0, 1, 2, 3, 4, 5, 5, 5]);
    assert.deepEqual(seq(plan({ kind: "independent", ratio: [1, 2, 3] }, 8, ["A", "B", "C"]), r.draw), ["A", "B", "B", "C", "C", "C", "C", "C"]); r.done();
    assert.deepEqual(seq(plan(iid, 4), () => 0), ["A", "A", "A", "A"]);
  });
});

describe("permuted-block randomization", () => {
  it("has exact ratio at completed fixed-block boundaries and a valid incomplete final block", () => {
    const arms = ["A", "B", "C"]; const ratio = [1, 2, 3];
    const values = seq(plan({ kind: "permuted-block", ratio, blockSizes: [12] }, 101, arms), seeded(321));
    assert.equal(values.length, 101);
    for (let offset = 0; offset + 12 <= values.length; offset += 12) assert.deepEqual(counts(values.slice(offset, offset + 12), arms), [2, 4, 6]);
    assertPrefixBound(values, ratio, arms, 1, 2);
  });
  it("samples a new variable block size each block and truncates only after full shuffling", () => {
    // Choose size 2, preserve AB; choose size 4, preserve AABB; choose size 4, preserve AABB, take one.
    const r = scripted([0, 1, 1, 3, 2, 1, 1, 3, 2, 1]);
    assert.deepEqual(seq(plan({ kind: "permuted-block", ratio: [1, 1], blockSizes: [4, 2] }, 7), r.draw), ["A", "B", "A", "A", "B", "B", "A"]); r.done();
  });
  it("allows a capacity smaller than one full block", () => {
    const r = scripted([0, 0, 0]);
    assert.deepEqual(seq(plan(pbr, 1), r.draw), ["A"]); r.done();
  });
});

describe("merged-block randomization", () => {
  it("reproduces the published two-lane, ten-unit example (van der Pas 2019, p. 248)", () => {
    const r = scripted([1, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1]);
    assert.equal(seq(plan(mbr), r.draw).join(""), "AABBBAABBA"); r.done();
  });
  it("enumerates the actual n=4 support and reproduces the published deterministic-third probability", () => {
    const support = new Set<string>(); let equalFirstTwo = 0;
    for (let bits = 0; bits < 256; bits++) {
      const r = scripted(Array.from({ length: 8 }, (_, i) => (bits >> i) & 1));
      const values = seq(plan(mbr, 4), r.draw); r.done();
      support.add(values.join(""));
      if (values[0] === values[1]) equalFirstTwo++;
    }
    // The paper lists AAAB and BBBA, which violate the MTI at prefix 3.
    // ABBB and BAAA are feasible instead. The published support cardinality is correct.
    assert.deepEqual([...support].sort(), ["AABA", "AABB", "ABAA", "ABAB", "ABBA", "ABBB", "BAAA", "BAAB", "BABA", "BABB", "BBAA", "BBAB"]);
    assert.equal(equalFirstTwo / 256, 1 / 4);
  });
  it("does not force final balance and respects the 1:1 imbalance bound at every prefix", () => {
    const r = scripted([1, 1, 0, 1]);
    assert.deepEqual(seq(plan(mbr, 2), r.draw), ["A", "A"]); r.done();
    for (let n = 1; n <= 101; n++) assertPrefixBound(seq(plan(mbr, n), seeded(n)), [1, 1], ["A", "B"], 2);
  });
  it("supports unequal ratios, multiple arms, and the literal nonreduced basis block size", () => {
    for (const ratio of [[1, 2, 3], [2, 2, 2], [4, 1, 2]]) {
      for (const n of [1, 5, 14, 101]) {
        const arms = ["A", "B", "C"];
        const result = seq(plan({ kind: "merged-block", ratio }, n, arms), seeded(n));
        assert.equal(result.length, n); assertPrefixBound(result, ratio, arms, 2);
      }
    }
    const r = scripted([3, 2, 1, 3, 2, 1, 0]);
    assert.deepEqual(seq(plan({ kind: "merged-block", ratio: [2, 2] }, 1), r.draw), ["A"]); r.done();
  });
  it("starts a fresh pair of basis streams in each stratum", () => {
    const r = scripted([1, 1, 0, 0, 0, 1]);
    const input = plan(mbr, 1, ["A", "B"], [{ id: "centre1", capacity: 1 }, { id: "centre2", capacity: 1 }]);
    assert.deepEqual(generateConcealedRandomization(input, r.draw).sequences, [{ stratumId: "centre1", armIds: ["A"] }, { stratumId: "centre2", armIds: ["B"] }]); r.done();
  });
});

describe("reproducibility and statistical benchmarks", () => {
  it("is reproducible with injected deterministic randomness without mutating input", () => {
    for (const method of [mbr, pbr, iid]) {
      const input = plan(method, 51); const before = JSON.stringify(input);
      assert.deepEqual(generateConcealedRandomization(input, seeded(987)), generateConcealedRandomization(input, seeded(987)));
      assert.equal(JSON.stringify(input), before);
    }
  });
  it("reproduces the qualitative balance/predictability comparison with a fixed simulation stream", () => {
    const draw = seeded(0x8f123abc);
    function metrics(method: RandomizationMethod) {
      let guesses = 0; let imbalanced = 0; let a = 0;
      const runs = 2000; const n = 50;
      for (let run = 0; run < runs; run++) {
        let diff = 0;
        for (const arm of seq(plan(method, n), draw)) {
          const step = arm === "A" ? 1 : -1;
          a += Number(step === 1);
          guesses += diff === 0 ? 0.5 : Number(diff * step < 0);
          diff += step; imbalanced += Number(Math.abs(diff) >= 2);
        }
      }
      return { guess: guesses / (runs * n), imbalance: imbalanced / (runs * n), a: a / (runs * n) };
    }
    const merged = metrics(mbr); const blocked = metrics(pbr); const independent = metrics(iid);
    // Broad reference bands, not significance tests. Ties use their exact 1/2 expectation.
    assert.ok(merged.guess > 0.65 && merged.guess < 0.72);
    assert.ok(blocked.guess > 0.68 && blocked.guess < 0.74);
    assert.ok(merged.guess < blocked.guess);
    assert.ok(independent.guess > 0.48 && independent.guess < 0.52);
    assert.ok(merged.imbalance > blocked.imbalance && merged.imbalance < independent.imbalance);
    assert.ok(merged.imbalance > 0.09 && merged.imbalance < 0.15);
    for (const result of [merged, blocked, independent]) assert.ok(Math.abs(result.a - 0.5) < 0.02);
  });
  it("uses the secure server entry point for valid sequences and rejects invalid plans", () => {
    const result = generateSecureRandomization(plan(mbr, 101));
    assert.equal(result.sequences[0].armIds.length, 101);
    assertPrefixBound(result.sequences[0].armIds, [1, 1], ["A", "B"], 2);
    assert.throws(() => generateSecureRandomization(null));
  });
});
