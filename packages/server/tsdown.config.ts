import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/main.ts", "src/sandboxPrepare.ts", "src/sandboxRunner.ts"],
  platform: "node",
  format: "esm",
  fixedExtension: false,
  dts: false,
  sourcemap: true,
});
