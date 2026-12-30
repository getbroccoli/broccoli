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
  const branch = git("rev-parse", "HEAD").trim();
  const sides = { branch, fork: git("merge-base", branch, main).trim(), main };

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
  // Before the commit, which a signing key or a hook can stop.
  report(releases, sides);
  finishMerge();
}

function refuseUnfinishedWork() {
  if (runGit("rev-parse", "--verify", "--quiet", "MERGE_HEAD").status === 0) {
    throw new Error("Finish or abort the current merge first.");
  }
  if (git("status", "--porcelain", "--untracked-files=no") !== "") {
    throw new Error("Commit your changes first.");
  }
}

/** A package's version on this branch and, when `main` raised it too, how to settle the two. */
function readRelease(name, sides) {
  const versionAt = (commit) => JSON.parse(readAt(commit, `packages/${name}/package.json`)).version;
  const version = versionAt(sides.branch);
  const forkVersion = versionAt(sides.fork);
  const mainVersion = versionAt(sides.main);
  if (!isNewer(version, forkVersion) || !isNewer(mainVersion, forkVersion)) {
    return { name, version };
  }
  const { entry, mergedVersion, older } = readChangelog(name, version, sides);
  const next = entry
    ? nextVersion(version, mergedVersion ?? forkVersion, mainVersion)
    : mainVersion;
  return { name, version, next, entry, older };
}

/**
 * This branch's changelog as its own new `entry` and the `older` text. New entries that `main` has
 * too came from the branch this one was built on: `mergedVersion` is the newest of them.
 */
function readChangelog(name, version, { branch, fork, main }) {
  const path = `packages/${name}/CHANGELOG.md`;
  const forkHeadings = sectionsOf(readAt(fork, path)).map(headingOf);
  const isNew = (section) => !forkHeadings.includes(headingOf(section));
  const mainBodies = sectionsOf(readAt(main, path)).filter(isNew).map(bodyOf);
  const isMerged = (section) => mainBodies.includes(bodyOf(section));

  const sections = sectionsOf(readAt(branch, path));
  const added = sections.filter(isNew);
  const own = added.filter((section) => !isMerged(section));
  if (own.length > 1) {
    throw new Error(
      `${path} adds ${own.length} entries. One pull request publishes one version, so make them one.`,
    );
  }
  const merged = added.find(isMerged);
  if (headingOf(own[0] ?? merged ?? "") !== `## ${version}`) {
    throw new Error(`${path} has no "## ${version}" entry.`);
  }
  return {
    entry: own[0],
    mergedVersion: merged && headingOf(merged).replace("## ", ""),
    older: sections.filter((section) => !isNew(section)).join(""),
  };
}

function sectionsOf(changelog) {
  return changelog.split(/^(?=## )/m);
}

function headingOf(section) {
  return section.split("\n", 1)[0];
}

/** An entry without its number, which differs when the branch it came from was renumbered. */
function bodyOf(section) {
  return section.slice(headingOf(section).length).trim();
}

/** The same step the author took from `previousVersion`, counted from `mainVersion`. */
function nextVersion(version, previousVersion, mainVersion) {
  if (isNewer(version, mainVersion)) return version;
  const [previousMajor, previousMinor] = previousVersion.split(".");
  const [major, minor] = version.split(".");
  const [mainMajor, mainMinor, mainPatch] = mainVersion.split(".").map(Number);
  if (major !== previousMajor) return `${mainMajor + 1}.0.0`;
  if (minor !== previousMinor) return `${mainMajor}.${mainMinor + 1}.0`;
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

/** Merges the older entries, then puts the branch's own on top. */
function settleChangelog({ name, version, next, entry, older }, sides) {
  const path = `packages/${name}/CHANGELOG.md`;
  const merged = mergeTexts(older, readAt(sides.fork, path), readAt(sides.main, path));
  if (!entry) return { path, ...merged };
  const renumbered = `${entry.replace(`## ${version}`, `## ${next}`).trimEnd()}\n\n`;
  // A conflict in the newest older entry starts with its marker, not its heading.
  const text = merged.text.replace(/^(?=## |<<<<<<< )/m, () => renumbered);
  return { path, text, hasConflict: merged.hasConflict };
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
  // A conflict git solves from memory would be missing from the list of conflicts.
  const options = ["--no-commit", "--no-ff", "--no-rerere-autoupdate", "-m", "Merge origin/main"];
  const merge = runGit("merge", ...options, main);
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

function report(releases, sides) {
  const renumbered = releases.filter(({ version, next }) => next && next !== version);
  const width = Math.max(...PACKAGES.map((name) => name.length));
  for (const release of releases) {
    const { name, version, next } = release;
    const change = renumbered.includes(release) ? `${version} → ${next}` : "unchanged";
    console.log(`${name.padEnd(width)}  ${change}`);
  }
  for (const { version } of renumbered) {
    for (const place of findOwnLinesNaming(version, sides)) {
      console.log(`Still says ${version}: ${place}`);
    }
  }
}

/** Where the working tree names `version` on a line this branch wrote, also after `main` moved it. */
function findOwnLinesNaming(version, { branch, fork }) {
  const textsAt = (commit) => findLinesNaming(version, commit).map(({ text }) => text);
  // That heading now belongs to the entry of `main`.
  const notOwn = [`## ${version}`, ...textsAt(fork)];
  const ownTexts = textsAt(branch).filter((text) => !notOwn.includes(text));
  return findLinesNaming(version)
    .filter(({ text }) => ownTexts.includes(text))
    .map(({ file, line }) => `${file}:${line}`);
}

function findLinesNaming(version, ...commit) {
  const pattern = `(^|[^0-9.])${version.replaceAll(".", "\\.")}([^0-9]|$)`;
  const { stdout } = runGit("grep", "--no-color", "-nIE", "-e", pattern, ...commit);
  const found = stdout.matchAll(/^(?:[0-9a-f]{40}:)?(.+?):(\d+):(.*)$/gm);
  return [...found].map(([, file, line, text]) => ({ file, line, text }));
}

function readAt(commit, path) {
  return git("show", `${commit}:${path}`);
}

/** Runs git and throws when it fails. */
function git(...args) {
  const { status, stdout, stderr } = runGit(...args);
  if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr || stdout}`);
  return stdout;
}

/** Runs git where a failing status is an answer, such as "no match" or "conflict". */
function runGit(...args) {
  return spawnSync("git", args, { encoding: "utf8", maxBuffer: Infinity });
}
