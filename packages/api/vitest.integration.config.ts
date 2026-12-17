import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests averaging 3 s or more carry `// @module-tag slow`; pull requests skip them (docs/testing.md).
    tags: [{ name: "slow" }],
    ...(process.env.SKIP_SLOW_TESTS && { tagsFilter: ["!slow"] }),
    include: ["src/**/*.int.test.ts"],
    // Reuse imports across files; fixtures still create a fresh database per test.
    isolate: false,
    globalSetup: ["test/support/globalSetup.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
