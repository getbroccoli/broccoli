import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/dates/index.ts",
    "src/db/index.ts",
    "src/module/index.ts",
    "src/events/index.ts",
    "src/jobs/index.ts",
    "src/graphql/index.ts",
    "src/security/index.ts",
  ],
  platform: "node",
  format: "esm",
  // One file per source file, so a class such as `ApplicationError` exists once for every entry.
  unbundle: true,
  fixedExtension: false,
  dts: true,
  sourcemap: true,
});
