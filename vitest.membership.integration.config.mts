import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

// Opt-in actual authenticated Development database and Storage requests.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/integration/membership.integration.test.ts"],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
