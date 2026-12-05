import { defineConfig } from "tsdown";

import packageJson from "./package.json" with { type: "json" };

export default defineConfig({
  // Every package export with code, built from the source its `development` condition names.
  entry: Object.values(packageJson.exports).flatMap((target) =>
    typeof target === "string" ? [] : [target.development],
  ),
  platform: "node",
  format: "esm",
  // One file per source file, so a class such as `ApplicationError` exists once for every entry.
  unbundle: true,
  fixedExtension: false,
  dts: true,
  sourcemap: true,
});
