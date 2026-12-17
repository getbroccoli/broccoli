import { defineConfig } from "vitest/config";

export default defineConfig({
  // Load the same graphql build as Node and Apollo do; two copies break `instanceof GraphQLError`.
  resolve: { alias: [{ find: /^graphql$/, replacement: "graphql/index.js" }] },
  test: {
    // Tests averaging 3 s or more carry `// @module-tag slow`; pull requests skip them (docs/testing.md).
    tags: [{ name: "slow" }],
    ...(process.env.SKIP_SLOW_TESTS && { tagsFilter: ["!slow"] }),
    include: ["src/**/*.test.ts"],
    // Integration tests need Postgres; `pnpm test:integration` runs them. Evals call the real model; `pnpm eval` runs them.
    // Property tests run many cases against Postgres; `pnpm test:pbt` runs them. Load tests: `pnpm test:load`.
    exclude: [
      "src/**/*.int.test.ts",
      "src/**/*.eval.test.ts",
      "src/**/*.pbt.test.ts",
      "src/**/*.load.test.ts",
    ],
  },
});
