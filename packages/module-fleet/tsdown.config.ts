import { defineConfig } from "tsdown";

// One built file per entry; `package.sh` adds the manifest and migrations and packs them.
export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    platform: "node",
    outDir: "dist/package/server",
    fixedExtension: true,
  },
  {
    entry: { index: "web/index.ts" },
    platform: "browser",
    outDir: "dist/package/web",
    tsconfig: "web/tsconfig.json",
    fixedExtension: false,
    dts: false,
    // The app provides the web SDK, so the module shares its React, router and Apollo client.
    deps: { neverBundle: [/^@broccoli\/web-sdk(\/|$)/] },
  },
]);
