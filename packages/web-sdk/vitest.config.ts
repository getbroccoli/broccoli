import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["{src,codegen}/**/*.test.ts"] },
});
