import { defineConfig } from "vitest/config";

export default defineConfig({
  // Integration tests need Postgres; `pnpm test:integration` runs them.
  test: { include: ["src/**/*.test.ts"], exclude: ["src/**/*.int.test.ts"] },
});
