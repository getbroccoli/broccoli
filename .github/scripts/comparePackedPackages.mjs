// Packs the named workspace packages at HEAD and at the given base, and fails when the
// source manifest or the extracted package files differ. Builds only the SDKs in the list.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const [base, ...dirs] = process.argv.slice(2);
if (!base || dirs.length === 0) {
  console.error("Usage: comparePackedPackages.mjs <base sha> <package dir>...");
  process.exit(2);
}

const head = git("rev-parse", "HEAD");
const scratch = mkdtempSync(join(tmpdir(), "package-versions-"));
const worktree = join(scratch, "base");
let worktreeAdded = false;

try {
  git("worktree", "add", "--detach", worktree, base);
  worktreeAdded = true;
  buildSdks(dirs.filter((dir) => dir === "sdk" || dir === "web-sdk"));
  let failed = false;
  for (const dir of dirs) {
    const version = JSON.parse(
      readFileSync(join(repo, "packages", dir, "package.json"), "utf8"),
    ).version;
    const files = differences(dir);
    if (files.length === 0) continue;
    console.log(
      `::error::@getbroccoli/${dir} ${version} matches ${base} and ${head} but the published files differ.`,
    );
    for (const file of files) console.log(file);
    failed = true;
  }
  if (failed) process.exitCode = 1;
} finally {
  if (worktreeAdded) spawnSync("git", ["worktree", "remove", "--force", worktree], { cwd: repo });
  rmSync(scratch, { recursive: true, force: true });
}

function buildSdks(sdks) {
  if (sdks.length === 0) return;
  const filters = sdks.flatMap((dir) => ["--filter", `@getbroccoli/${dir}`]);
  for (const root of [repo, worktree]) {
    run("pnpm", ["install", "--ignore-scripts", "--frozen-lockfile"], root);
    run("pnpm", ["exec", "turbo", "build", ...filters], root);
  }
}

function differences(dir) {
  const baseManifest = execFileSync("git", ["show", `${base}:packages/${dir}/package.json`], {
    cwd: repo,
  });
  const headManifest = readFileSync(join(repo, "packages", dir, "package.json"));
  const files = baseManifest.equals(headManifest) ? [] : [`packages/${dir}/package.json`];
  const headTree = join(scratch, `head-${dir}`);
  const baseTree = join(scratch, `base-${dir}`);
  extract(pack(join(repo, "packages", dir), join(scratch, `head-pack-${dir}`)), headTree);
  extract(pack(join(worktree, "packages", dir), join(scratch, `base-pack-${dir}`)), baseTree);
  return [...files, ...diffNames(join(baseTree, "package"), join(headTree, "package"))];
}

function pack(cwd, destination) {
  mkdirSync(destination, { recursive: true });
  const output = execFileSync("pnpm", ["pack", "--json", "--pack-destination", destination], {
    cwd,
    encoding: "utf8",
  });
  const parsed = JSON.parse(output);
  return parsed.filename ?? parsed[0].filename;
}

function extract(archive, destination) {
  mkdirSync(destination, { recursive: true });
  run("tar", ["-xzf", archive, "-C", destination], repo);
}

function diffNames(left, right) {
  const result = spawnSync(
    "git",
    ["diff", "--no-index", "--no-ext-diff", "--name-status", "--", left, right],
    { encoding: "utf8" },
  );
  if (result.status === null || result.status > 1) {
    throw new Error(result.stderr || `Could not compare ${left} and ${right}.`);
  }
  // A file that exists on only one side is /dev/null in --name-only. The status line keeps its path.
  return result.stdout
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => packedPaths(line, left, right));
}

function packedPaths(line, left, right) {
  return line
    .split("\t")
    .slice(1)
    .map((path) => {
      for (const root of [left, right]) {
        const prefix = `${root}/`;
        if (path.startsWith(prefix)) return path.slice(prefix.length);
      }
      return path;
    });
}

function git(...args) {
  return execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

function run(command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: "inherit" });
}
