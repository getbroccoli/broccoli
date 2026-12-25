import { defineConfig } from "vitest/config";

// Evals call the real model with your key; they are never part of `pnpm check` or CI.
if (!process.env.EVAL_OPEN_ROUTER_KEY) {
  throw new Error("Set EVAL_OPEN_ROUTER_KEY to run the evals");
}

export default defineConfig({
  // Load the same graphql build as Node and Apollo do; two copies break `instanceof GraphQLError`.
  resolve: { alias: [{ find: /^graphql$/, replacement: "graphql/index.js" }] },
  test: {
    include: ["test/evals/**/*.eval.test.ts"],
    reporters: ["verbose"],
    globalSetup: ["test/support/globalSetup.ts"],
    setupFiles: ["test/support/composedModules.ts"],
    testTimeout: 300_000,
    hookTimeout: 30_000,
  },
});
