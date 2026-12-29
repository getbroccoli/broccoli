import { defineConfig } from "vitest/config";

export default defineConfig({
  // Load the same graphql build as Node and Apollo do; two copies break `instanceof GraphQLError`.
  resolve: { alias: [{ find: /^graphql$/, replacement: "graphql/index.js" }] },
  test: {
    // Tests averaging 3 s or more carry `// @module-tag slow`; pull requests skip them (docs/testing.md).
    tags: [{ name: "slow" }],
    ...(process.env.SKIP_SLOW_TESTS && { tagsFilter: ["!slow"] }),
    include: ["test/e2e/**/*.test.ts"],
    globalSetup: ["test/support/globalSetup.ts"],
    setupFiles: ["test/support/composedModules.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
