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
    // The app's import map provides these, so the module shares its React, router, Apollo client and web SDK.
    deps: {
      neverBundle: [/^(react|@apollo\/client|@tanstack\/react-router|@getbroccoli\/web-sdk)(\/|$)/],
    },
  },
]);
