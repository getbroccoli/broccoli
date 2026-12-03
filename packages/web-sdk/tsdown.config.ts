import { defineConfig } from "tsdown";

import packageJson from "./package.json" with { type: "json" };

export default defineConfig({
  // Every package export with types, built from the source its `development` condition names.
  entry: Object.values(packageJson.exports).flatMap((target) =>
    typeof target === "string" ? [] : [target.development],
  ),
  platform: "browser",
  format: "esm",
  // One file per source file, so the app's bundler keeps only what it uses.
  unbundle: true,
  fixedExtension: false,
  dts: true,
  sourcemap: true,
});
