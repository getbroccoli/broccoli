#!/usr/bin/env node
// Copies the module template into a folder: `npm create @getbroccoli/module <folder>`.
import { constants, copyFileSync, cpSync, lstatSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("template", import.meta.url));
// npm leaves `.gitignore` out of published packages, so the template keeps it under another name.
const IGNORE_FILE = "gitignore";
const targetOf = (path) => (path === IGNORE_FILE ? ".gitignore" : path);

const folder = process.argv[2];
if (!folder) fail("Usage: npm create @getbroccoli/module <folder>");
// A folder the template writes into may exist already; anything else at its paths is in the way.
const clashes = readdirSync(template, { recursive: true })
  .filter((path) => {
    const found = entryAt(join(folder, targetOf(path)));
    return found && !(found.isDirectory() && statSync(join(template, path)).isDirectory());
  })
  .map(targetOf)
  .sort();
if (clashes.length > 0) {
  fail(`${folder} already holds ${clashes.join(", ")}, which the template would overwrite.`);
}
// A file that appears after the check above still stops the copy instead of being overwritten.
cpSync(template, folder, {
  recursive: true,
  force: false,
  errorOnExist: true,
  filter: (source) => source !== join(template, IGNORE_FILE),
});
copyFileSync(join(template, IGNORE_FILE), join(folder, ".gitignore"), constants.COPYFILE_EXCL);
console.log(`Created ${folder}. Next: cd ${folder} && pnpm install && pnpm package`);

/** The entry at `path` itself, a link included, or undefined when nothing is there. */
function entryAt(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    // ENOTDIR: a file stands where a folder on the path would be, which its own path reports.
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
    throw error;
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
