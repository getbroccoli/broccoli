#!/usr/bin/env node
// Copies the module template into a new folder: `npm create @getbroccoli/module <folder>`.
import { cpSync, existsSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
if (!folder) fail("Usage: npm create @getbroccoli/module <folder>");
if (existsSync(folder) && readdirSync(folder).length > 0) {
  fail(`${folder} already exists and is not empty.`);
}
cpSync(new URL("template", import.meta.url), folder, { recursive: true });
// npm leaves `.gitignore` out of published packages, so the template keeps it under another name.
renameSync(join(folder, "gitignore"), join(folder, ".gitignore"));
console.log(`Created ${folder}. Next: cd ${folder} && pnpm install && pnpm package`);

function fail(message) {
  console.error(message);
  process.exit(1);
}
