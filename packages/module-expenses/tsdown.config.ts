import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  platform: "node",
  format: "esm",
  // Keep the source layout in dist, so the SDL read from import.meta.url still sits next to it.
  unbundle: true,
  fixedExtension: false,
  sourcemap: true,
  copy: [{ from: "src/**/*.graphql", flatten: false }],
});
