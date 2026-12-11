#!/usr/bin/env node
// Copies the module template into a folder: `npm create @getbroccoli/module <folder>`.
import { copyFileSync, cpSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("template", import.meta.url));
// npm leaves `.gitignore` out of published packages, so the template keeps it under another name.
const IGNORE_FILE = "gitignore";

const folder = process.argv[2];
if (!folder) fail("Usage: npm create @getbroccoli/module <folder>");
const clashes = readdirSync(template, { recursive: true })
  .filter((file) => statSync(join(template, file)).isFile())
  .map((file) => (file === IGNORE_FILE ? ".gitignore" : file))
  .filter((file) => existsSync(join(folder, file)))
  .sort();
if (clashes.length > 0) {
  fail(`${folder} already holds ${clashes.join(", ")}, which the template would overwrite.`);
}
cpSync(template, folder, {
  recursive: true,
  filter: (source) => source !== join(template, IGNORE_FILE),
});
copyFileSync(join(template, IGNORE_FILE), join(folder, ".gitignore"));
console.log(`Created ${folder}. Next: cd ${folder} && pnpm install && pnpm package`);

function fail(message) {
  console.error(message);
  process.exit(1);
}
