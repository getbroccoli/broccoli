// Gives this branch the next free version of each SDK whose version another pull request took on
// `main` first. It merges `origin/main` and settles the version and the changelog itself, because
// merging those two by hand is what goes wrong.
import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PACKAGES = ["sdk", "web-sdk", "create-module"];

try {
  renumberSdks();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

function renumberSdks() {
  refuseUnfinishedWork();
  git("fetch", "--quiet", "origin", "main");
  // Pinned: a fetch in another worktree moves `origin/main` while this runs.
  const main = git("rev-parse", "origin/main").trim();
  const sides = { branch: "HEAD", fork: git("merge-base", "HEAD", main).trim(), main };

  const releases = PACKAGES.map((name) => readRelease(name, sides));
  const overtaken = releases.filter(({ next }) => next);
  if (overtaken.length === 0) {
    console.log("main took none of this branch's versions.");
    return;
  }

  // Everything that can refuse runs before the merge touches the branch.
  const settledFiles = overtaken.flatMap((release) => [
    settlePackageJson(release, sides),
    settleChangelog(release, sides),
  ]);
  startMerge(main);
  for (const { path, text, hasConflict } of settledFiles) {
    writeFileSync(path, text);
    if (!hasConflict) git("add", path);
  }
  finishMerge();
  report(releases, main);
}

function refuseUnfinishedWork() {
  if (runGit("rev-parse", "--verify", "--quiet", "MERGE_HEAD").status === 0) {
    throw new Error("Finish or abort the current merge first.");
  }
  if (git("status", "--porcelain", "--untracked-files=no") !== "") {
    throw new Error("Commit your changes first.");
  }
}

/** A package's version on this branch, and its `next` one when both this branch and `main` raised it. */
function readRelease(name, { branch, fork, main }) {
  const versionAt = (commit) => JSON.parse(readAt(commit, `packages/${name}/package.json`)).version;
  const version = versionAt(branch);
  const forkVersion = versionAt(fork);
  const mainVersion = versionAt(main);
  const isOvertaken = isNewer(version, forkVersion) && isNewer(mainVersion, forkVersion);
  return { name, version, next: isOvertaken && nextVersion(version, forkVersion, mainVersion) };
}

/** The same step the author took from `forkVersion`, counted from `mainVersion`. */
function nextVersion(version, forkVersion, mainVersion) {
  if (isNewer(version, mainVersion)) return version;
  const [forkMajor, forkMinor] = forkVersion.split(".");
  const [major, minor] = version.split(".");
  const [mainMajor, mainMinor, mainPatch] = mainVersion.split(".").map(Number);
  if (major !== forkMajor) return `${mainMajor + 1}.0.0`;
  if (minor !== forkMinor) return `${mainMajor}.${mainMinor + 1}.0`;
  return `${mainMajor}.${mainMinor}.${mainPatch + 1}`;
}

function isNewer(version, other) {
  return version.localeCompare(other, "en", { numeric: true }) > 0;
}

/** Merges the file with the new version on every side, so that line cannot conflict. */
function settlePackageJson({ name, next }, sides) {
  const path = `packages/${name}/package.json`;
  const textAt = (commit) => readAt(commit, path).replace(/(?<=^ {2}"version": ")[^"]+/m, next);
  return { path, ...mergeTexts(textAt(sides.branch), textAt(sides.fork), textAt(sides.main)) };
}

/** Merges the older entries without the branch's own, then puts that one on top. */
function settleChangelog({ name, version, next }, sides) {
  const path = `packages/${name}/CHANGELOG.md`;
  const branch = readAt(sides.branch, path);
  const fork = readAt(sides.fork, path);
  const entry = findOwnEntry(path, version, branch, fork);
  const older = mergeTexts(branch.replace(entry, ""), fork, readAt(sides.main, path));
  const renumbered = `${entry.replace(`## ${version}`, `## ${next}`).trimEnd()}\n\n`;
  // A conflict in the newest older entry starts with its marker, not its heading.
  const text = older.text.replace(/^(?=## |<<<<<<< )/m, () => renumbered);
  return { path, text, hasConflict: older.hasConflict };
}

function findOwnEntry(path, version, branch, fork) {
  const sectionsOf = (changelog) => changelog.split(/^(?=## )/m);
  const headingOf = (section) => section.split("\n", 1)[0];
  const forkHeadings = sectionsOf(fork).map(headingOf);
  const added = sectionsOf(branch).filter((section) => !forkHeadings.includes(headingOf(section)));
  if (added.length > 1) {
    throw new Error(
      `${path} adds ${added.length} entries. One pull request publishes one version, so make them one.`,
    );
  }
  if (added.length === 0 || headingOf(added[0]) !== `## ${version}`) {
    throw new Error(`${path} has no "## ${version}" entry.`);
  }
  return added[0];
}

function mergeTexts(branch, fork, main) {
  using folder = mkdtempDisposableSync(join(tmpdir(), "renumber-sdks-"));
  const labels = ["this branch", "before both", "origin/main"];
  const files = [branch, fork, main].map((text, index) => {
    const file = join(folder.path, String(index));
    writeFileSync(file, text);
    return file;
  });
  const merged = runGit("merge-file", "-p", ...labels.flatMap((label) => ["-L", label]), ...files);
  // The status counts the conflicts, up to 127; above that, git failed.
  if (merged.status > 127) throw new Error(merged.stderr);
  return { text: merged.stdout, hasConflict: merged.status > 0 };
}

function startMerge(main) {
  const merge = runGit("merge", "--no-commit", "--no-ff", "-m", "Merge origin/main", main);
  // A conflict also fails, but leaves the merge open.
  if (runGit("rev-parse", "--verify", "--quiet", "MERGE_HEAD").status !== 0) {
    throw new Error(merge.stderr || merge.stdout);
  }
}

function finishMerge() {
  const conflicts = git("diff", "--name-only", "--diff-filter=U").trim();
  if (conflicts === "") {
    git("commit", "--no-edit", "--cleanup=strip");
    console.log("Merged origin/main.");
    return;
  }
  console.error("Resolve these conflicts, then commit the merge:");
  console.error(conflicts.replace(/^/gm, "  "));
  process.exitCode = 1;
}

function report(releases, main) {
  const width = Math.max(...PACKAGES.map((name) => name.length));
  for (const { name, version, next } of releases) {
    const isRenumbered = next && next !== version;
    console.log(name.padEnd(width), isRenumbered ? ` ${version} → ${next}` : " unchanged");
  }
  for (const { version, next } of releases) {
    if (!next || next === version) continue;
    for (const place of findOwnLinesNaming(version, main)) {
      console.log(`Still says ${version}: ${place}`);
    }
  }
}

/** Where the working tree names `version` on a line that `main` does not have in that file. */
function findOwnLinesNaming(version, main) {
  const mainLines = findLinesNaming(version, main).map(({ file, text }) => `${file}:${text}`);
  return findLinesNaming(version)
    .filter(({ file, text }) => !mainLines.includes(`${file}:${text}`))
    .map(({ file, line }) => `${file}:${line}`);
}

function findLinesNaming(version, ...commit) {
  const pattern = `(^|[^0-9.])${version.replaceAll(".", "\\.")}([^0-9]|$)`;
  const { stdout } = runGit("grep", "-nIE", "-e", pattern, ...commit);
  const found = stdout.matchAll(/^(?:[0-9a-f]{40}:)?(.+?):(\d+):(.*)$/gm);
  return [...found].map(([, file, line, text]) => ({ file, line, text }));
}

function readAt(commit, path) {
  return git("show", `${commit}:${path}`);
}

/** Runs git and returns what it printed. */
function git(...args) {
  const { status, stdout, stderr } = runGit(...args);
  if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr || stdout}`);
  return stdout;
}

/** Runs git where a failing status is an answer, such as "no match" or "conflict". */
function runGit(...args) {
  return spawnSync("git", args, { encoding: "utf8", maxBuffer: Infinity });
}
