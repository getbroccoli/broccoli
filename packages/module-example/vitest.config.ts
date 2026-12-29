import { defineConfig } from "vitest/config";

export default defineConfig({
  // Integration tests need Postgres; `pnpm test:integration` runs them. Evals call the real model; `pnpm eval` runs them.
  test: {
    include: ["*.test.ts", "src/**/*.test.ts"],
    exclude: ["src/**/*.int.test.ts", "src/**/*.eval.test.ts"],
  },
});
