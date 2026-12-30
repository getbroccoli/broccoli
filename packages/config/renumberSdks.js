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

/** A package's version on this branch, and its `next` one when both this branch and `main` raised it. */
function readRelease(name, sides) {
  const versionAt = (commit) => JSON.parse(readAt(commit, `packages/${name}/package.json`)).version;
  const version = versionAt(sides.branch);
  const forkVersion = versionAt(sides.fork);
  const mainVersion = versionAt(sides.main);
  const isOvertaken =
    isNewer(version, forkVersion) &&
    isNewer(mainVersion, forkVersion) &&
    !isPublished(name, version, sides);
  return { name, version, next: isOvertaken && nextVersion(version, forkVersion, mainVersion) };
}

/** Whether `main` has this version's entry, because the branch this one was built on merged. */
function isPublished(name, version, { branch, main }) {
  const path = `packages/${name}/CHANGELOG.md`;
  const entry = sectionsOf(readAt(branch, path)).find((own) => headingOf(own) === `## ${version}`);
  return entry && bodiesOf(readAt(main, path)).includes(bodyOf(entry));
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
  const main = readAt(sides.main, path);
  const entry = findOwnEntry(path, version, { branch, fork, main });
  const older = mergeTexts(branch.replace(entry, ""), fork, main);
  const renumbered = `${entry.replace(`## ${version}`, `## ${next}`).trimEnd()}\n\n`;
  // A conflict in the newest older entry starts with its marker, not its heading.
  const text = older.text.replace(/^(?=## |<<<<<<< )/m, () => renumbered);
  return { path, text, hasConflict: older.hasConflict };
}

function findOwnEntry(path, version, { branch, fork, main }) {
  const forkHeadings = sectionsOf(fork).map(headingOf);
  const mainBodies = bodiesOf(main);
  const added = sectionsOf(branch).filter(
    (section) =>
      !forkHeadings.includes(headingOf(section)) && !mainBodies.includes(bodyOf(section)),
  );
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

function bodiesOf(changelog) {
  return sectionsOf(changelog).map(bodyOf);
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

/** Where the working tree names `version` on a line this branch wrote. */
function findOwnLinesNaming(version, { branch, fork }) {
  const keyOf = ({ file, text }) => `${file}:${text}`;
  const forkLines = findLinesNaming(version, fork).map(keyOf);
  const ownLines = findLinesNaming(version, branch)
    // That heading now belongs to the entry of `main`.
    .filter(({ text }) => text !== `## ${version}`)
    .map(keyOf)
    .filter((key) => !forkLines.includes(key));
  return findLinesNaming(version)
    .filter((found) => ownLines.includes(keyOf(found)))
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
