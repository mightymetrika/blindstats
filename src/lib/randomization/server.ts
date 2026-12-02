// Node-only entry point. Never import from a client component or return this result
// in an action/route response. Persist the result in private server-side storage.
import { randomInt } from "node:crypto";
import { generateConcealedRandomization, type ConcealedRandomization } from "./engine";

/** Production entry point: no seed, RNG override or browser-supplied sequence. */
export function generateSecureRandomization(input: unknown): ConcealedRandomization {
  return generateConcealedRandomization(input, (bound) => randomInt(bound));
}
