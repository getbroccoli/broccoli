import { defineConfig } from "vitest/config";

// Other modules' use cases with the optional modules this build runs, composed as the server composes them.
export default defineConfig({
  test: {
    include: ["test/**/*.int.test.ts"],
    // Reuse imports across files; fixtures still create a fresh database per test.
    isolate: false,
    globalSetup: ["test/support/globalSetup.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
