#!/usr/bin/env node
// shortcut: typecheck runs TypeScript 7's native compiler while eslint and tsdown still load TypeScript 6's API; drop when typescript-eslint supports 7.
await import(new URL("lib/tsc.js", import.meta.resolve("typescript-7/package.json")).href);
