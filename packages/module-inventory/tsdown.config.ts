import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  platform: "node",
  format: "esm",
  // Keep the source layout in dist, so `../drizzle` read from import.meta.url still resolves.
  unbundle: true,
  fixedExtension: false,
  sourcemap: true,
});
