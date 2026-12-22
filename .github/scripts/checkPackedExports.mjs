// Fails when a packed npm package is missing a file its exports or bin declare.
// Pass tarballs from `pnpm pack --json`, or no arguments to pack the three workspace packages.
import { execFileSync } from "node:child_process";
import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const packages = ["sdk", "web-sdk", "create-module"];
const failures = [];

const archives = process.argv.slice(2);
if (archives.length === 0) {
  const destination = mkdtempSync(join(tmpdir(), "packed-exports-"));
  try {
    for (const name of packages) {
      const output = execFileSync("pnpm", ["pack", "--json", "--pack-destination", destination], {
        cwd: join(repo, "packages", name),
        encoding: "utf8",
      });
      archives.push(packFilename(output));
    }
    for (const archive of archives) checkArchive(archive);
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
} else {
  for (const archive of archives) checkArchive(archive);
}

if (failures.length > 0) {
  for (const failure of failures) console.error(failure);
  process.exit(1);
}

function checkArchive(archive) {
  const dir = mkdtempSync(join(tmpdir(), "packed-export-"));
  try {
    execFileSync("tar", ["-xzf", archive, "-C", dir], { stdio: ["ignore", "ignore", "inherit"] });
    const root = join(dir, "package");
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const members = regularFiles(root);
    for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
      for (const { condition, path } of literalTargets(
        manifest.name,
        `export ${subpath}`,
        target,
      )) {
        requireMember(
          manifest.name,
          condition ? `export ${subpath} condition ${condition}` : `export ${subpath}`,
          path,
          members,
        );
      }
    }
    const bin = manifest.bin ?? {};
    const bins = typeof bin === "string" ? [[manifest.name, bin]] : Object.entries(bin);
    for (const [name, target] of bins) {
      for (const { path } of literalTargets(manifest.name, `bin ${name}`, target)) {
        requireMember(manifest.name, `bin ${name}`, path, members);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function literalTargets(packageName, label, target) {
  if (typeof target === "string")
    return [{ condition: null, path: memberPath(packageName, label, target) }];
  if (target === null || typeof target !== "object" || Array.isArray(target)) {
    fail(
      `${packageName} ${label}: unsupported target. Only a literal relative path, or conditions that name one, is accepted.`,
    );
    return [];
  }
  return Object.entries(target).flatMap(([condition, value]) => {
    if (typeof value !== "string") {
      fail(
        `${packageName} ${label} condition ${condition}: unsupported target. Only a literal relative path is accepted.`,
      );
      return [];
    }
    return [{ condition, path: memberPath(packageName, `${label} condition ${condition}`, value) }];
  });
}

function memberPath(packageName, label, target) {
  if (target.startsWith("/") || target.split("/").includes("..") || /[*?]/.test(target)) {
    fail(
      `${packageName} ${label}: unsupported path ${target}. Only a literal relative path is accepted.`,
    );
    return "";
  }
  return target.replace(/^\.\//, "");
}

function requireMember(packageName, label, path, members) {
  if (path && !members.has(path)) {
    fail(`${packageName} ${label}: ${path} is not a regular file in the archive.`);
  }
}

function regularFiles(root) {
  const found = new Set();
  const walk = (directory, prefix) => {
    for (const name of readdirSync(directory)) {
      const path = prefix ? `${prefix}/${name}` : name;
      const stat = lstatSync(join(directory, name));
      if (stat.isFile()) found.add(path);
      else if (stat.isDirectory()) walk(join(directory, name), path);
    }
  };
  walk(root, "");
  return found;
}

function packFilename(output) {
  const parsed = JSON.parse(output);
  return parsed.filename ?? parsed[0].filename;
}

function fail(message) {
  failures.push(message);
}
