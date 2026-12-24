#!/usr/bin/env node
// Copies the module template into a folder: `npm create @getbroccoli/module <folder>`.
import {
  constants,
  copyFileSync,
  cpSync,
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("template", import.meta.url));
// npm leaves `.gitignore` out of published packages, so the template keeps it under another name.
const IGNORE_FILE = "gitignore";
const targetOf = (path) => (path === IGNORE_FILE ? ".gitignore" : path);

const folder = process.argv[2];
const USAGE =
  "Usage: npm create @getbroccoli/module <folder> [-- --sdk <version> --web-sdk <version>]";
if (folder === "--help" || folder === "-h") {
  console.log(USAGE);
  process.exit();
}
if (!folder || folder.startsWith("-")) fail(USAGE);
const versions = sdkVersionsOf(process.argv.slice(3));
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
// A file that appears after the check above is kept, not overwritten. No errorOnExist: Node 24.24 then refuses any existing folder.
cpSync(template, folder, {
  recursive: true,
  force: false,
  filter: (source) => source !== join(template, IGNORE_FILE),
});
copyFileSync(join(template, IGNORE_FILE), join(folder, ".gitignore"), constants.COPYFILE_EXCL);
if (versions) writeSdkVersions(folder, versions);
console.log(`Created ${folder}. Next: cd ${folder} && pnpm install && pnpm package`);

/** The SDK versions the flags name, or undefined when neither flag is given. */
function sdkVersionsOf(args) {
  const rest = args[0] === "--" ? args.slice(1) : args;
  const sdk = flagValue(rest, "--sdk");
  const webSdk = flagValue(rest, "--web-sdk");
  if (sdk === undefined && webSdk === undefined) return undefined;
  if (sdk === undefined) fail("Pass both --sdk and --web-sdk, or neither: --sdk is missing.");
  if (webSdk === undefined)
    fail("Pass both --sdk and --web-sdk, or neither: --web-sdk is missing.");
  requireVersion("--sdk", sdk);
  requireVersion("--web-sdk", webSdk);
  return { sdk, webSdk };
}

function flagValue(args, flag) {
  const equalsForm = args.find((arg) => arg.startsWith(`${flag}=`));
  if (equalsForm !== undefined) return equalsForm.slice(flag.length + 1);
  const index = args.indexOf(flag);
  return index >= 0 ? (args[index + 1] ?? "") : undefined;
}

function requireVersion(flag, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`${flag} must be a version of the form X.Y.Z.`);
}

/** Writes the SDK ranges the instance runs into the copied module's two manifests. */
function writeSdkVersions(folder, { sdk, webSdk }) {
  rewriteJson(join(folder, "package.json"), (packageJson) => {
    packageJson.dependencies["@getbroccoli/sdk"] = `^${sdk}`;
    packageJson.devDependencies["@getbroccoli/web-sdk"] = `^${webSdk}`;
  });
  rewriteJson(join(folder, "broccoli-module.json"), (manifest) => {
    manifest.sdk = `^${sdk}`;
    manifest.webSdk = `^${webSdk}`;
  });
}

function rewriteJson(path, change) {
  const json = JSON.parse(readFileSync(path, "utf8"));
  change(json);
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
}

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
