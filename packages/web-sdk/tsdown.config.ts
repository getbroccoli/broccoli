import { defineConfig } from "tsdown";

import packageJson from "./package.json" with { type: "json" };

const browserEntries = Object.values(packageJson.exports).flatMap((target) => {
  if (typeof target === "string" || !("development" in target)) return [];
  return typeof target.development === "string" ? [target.development] : [];
});

export default defineConfig([
  {
    // Every package export with types, built from the source its `development` condition names.
    entry: browserEntries,
    outDir: "dist",
    platform: "browser",
    format: "esm",
    // One file per source file, so the app's bundler keeps only what it uses.
    unbundle: true,
    fixedExtension: false,
    dts: true,
    sourcemap: true,
  },
  {
    // The GraphQL Code Generator helpers, built for Node so an installed package can load them.
    entry: ["codegen/index.ts", "codegen/typePolicies.ts"],
    outDir: "codegen/dist",
    platform: "node",
    format: "esm",
    fixedExtension: false,
    dts: true,
    // Types stay imports. GraphQL Code Generator loads graphql itself.
    deps: {
      neverBundle: [/^(graphql|@graphql-codegen\/plugin-helpers)(\/|$)/],
    },
  },
]);
