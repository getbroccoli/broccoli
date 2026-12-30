import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const command = fileURLToPath(new URL("./renumberSdks.js", import.meta.url));

test("puts the branch's entry above main's, under the next number, and commits the merge", () => {
  using repository = repositoryWith({
    fork: sdk("0.2.32", "## 0.2.32\n\n- Old.\n"),
    branch: sdk("0.2.33", "## 0.2.33\n\n- Ours.\n\n## 0.2.32\n\n- Old.\n"),
    main: sdk("0.2.33", "## 0.2.33\n\n- Theirs.\n\n## 0.2.32\n\n- Old.\n"),
  });

  const result = repository.renumber();

  expect(result.stdout).toBe(
    "Merged origin/main.\nsdk            0.2.33 → 0.2.34\nweb-sdk        unchanged\ncreate-module  unchanged\n",
  );
  expect(repository.sdkVersion()).toBe("0.2.34");
  expect(repository.read("packages/sdk/CHANGELOG.md")).toBe(
    "# Changelog\n\n## 0.2.34\n\n- Ours.\n\n## 0.2.33\n\n- Theirs.\n\n## 0.2.32\n\n- Old.\n",
  );
  expect(repository.git("status", "--porcelain")).toBe("");
  expect(repository.git("log", "-1", "--format=%B").trim()).toBe("Merge origin/main");
  expect(repository.git("rev-parse", "HEAD^2")).toBe(repository.git("rev-parse", "main"));
});

test.each([
  { step: "patch", branch: "0.2.33", main: "0.2.35", expected: "0.2.36" },
  { step: "patch", branch: "0.2.33", main: "0.3.0", expected: "0.3.1" },
  { step: "minor", branch: "0.3.0", main: "0.2.35", expected: "0.3.0" },
  { step: "minor", branch: "0.3.0", main: "0.3.0", expected: "0.4.0" },
  { step: "major", branch: "1.0.0", main: "1.0.0", expected: "2.0.0" },
])("moves a $step from $branch to $expected when main is at $main", (versions) => {
  using repository = repositoryWith({
    fork: sdk("0.2.32", "## 0.2.32\n"),
    branch: sdk(versions.branch, `## ${versions.branch}\n\n## 0.2.32\n`),
    main: sdk(versions.main, `## ${versions.main}\n\n## 0.2.32\n`),
  });

  const result = repository.renumber();

  expect(result.status).toBe(0);
  expect(repository.sdkVersion()).toBe(versions.expected);
});

test("keeps what both sides changed elsewhere in package.json and in older entries", () => {
  const older = "## 0.2.32\n\n- First.\n- Second.\n- Third.\n";
  using repository = repositoryWith({
    fork: sdk("0.2.32", older, { description: "SDK", license: "MIT", type: "module" }),
    branch: sdk("0.2.33", `## 0.2.33\n\n- Ours.\n\n${older.replace("Third", "Third, fixed")}`, {
      description: "SDK",
      license: "MIT",
      type: "commonjs",
    }),
    main: sdk("0.2.33", `## 0.2.33\n\n- Theirs.\n\n${older.replace("First", "First, fixed")}`, {
      description: "The SDK",
      license: "MIT",
      type: "module",
    }),
  });

  repository.renumber();

  expect(JSON.parse(repository.read("packages/sdk/package.json"))).toMatchObject({
    description: "The SDK",
    type: "commonjs",
  });
  expect(repository.read("packages/sdk/CHANGELOG.md")).toContain(
    "- First, fixed.\n- Second.\n- Third, fixed.\n",
  );
});

test("lists the lines only this branch has that still name its old number", () => {
  using repository = repositoryWith({
    fork: { ...sdk("0.2.32", "## 0.2.32\n"), "lock.yaml": "a\n" },
    branch: {
      ...sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"),
      "guide.md": "Since 0.2.32\nNeeds v0.2.33.\nNot 0.2.331\n",
    },
    main: { ...sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"), "lock.yaml": "b@0.2.33\n" },
  });

  const result = repository.renumber();

  expect(result.stdout).toContain("\nStill says 0.2.33: guide.md:2\n");
  expect(result.stdout.match(/Still says/g)).toHaveLength(1);
});

test("changes nothing when main took none of the branch's versions", () => {
  using repository = repositoryWith({
    fork: sdk("0.2.32", "## 0.2.32\n"),
    branch: sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"),
    main: { "readme.md": "New.\n" },
  });
  const before = repository.git("rev-parse", "HEAD");

  const result = repository.renumber();

  expect(result).toMatchObject({
    status: 0,
    stdout: "main took none of this branch's versions.\n",
  });
  expect(repository.git("rev-parse", "HEAD")).toBe(before);
});

test("settles the version and leaves another file's conflict to the author", () => {
  using repository = repositoryWith({
    fork: { ...sdk("0.2.32", "## 0.2.32\n"), "guide.md": "Old.\n" },
    branch: { ...sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"), "guide.md": "Ours.\n" },
    main: { ...sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"), "guide.md": "Theirs.\n" },
  });

  const result = repository.renumber();

  expect(result.status).toBe(1);
  expect(result.stderr).toBe("Resolve these conflicts, then commit the merge:\n  guide.md\n");
  expect(repository.sdkVersion()).toBe("0.2.34");
  expect(repository.git("diff", "--name-only", "--diff-filter=U")).toBe("guide.md\n");
});

test.each([
  {
    refused: "a raised version without its entry",
    changelog: "## 0.2.32\n",
    message: 'packages/sdk/CHANGELOG.md has no "## 0.2.33" entry.\n',
  },
  {
    refused: "two new entries",
    changelog: "## 0.2.33\n\n## 0.2.33-beta\n\n## 0.2.32\n",
    message:
      "packages/sdk/CHANGELOG.md adds 2 entries. One pull request publishes one version, so make them one.\n",
  },
])("refuses $refused, changing nothing", ({ changelog, message }) => {
  using repository = repositoryWith({
    fork: sdk("0.2.32", "## 0.2.32\n"),
    branch: sdk("0.2.33", changelog),
    main: sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"),
  });
  const before = repository.git("rev-parse", "HEAD");

  const result = repository.renumber();

  expect(result).toMatchObject({ status: 1, stderr: message });
  expect(repository.git("rev-parse", "HEAD")).toBe(before);
  expect(repository.git("status", "--porcelain")).toBe("");
});

test("refuses uncommitted changes, keeping them", () => {
  using repository = overtakenRepository();
  repository.write({ "packages/sdk/CHANGELOG.md": "Unsaved.\n" });

  const result = repository.renumber();

  expect(result).toMatchObject({ status: 1, stderr: "Commit your changes first.\n" });
  expect(repository.read("packages/sdk/CHANGELOG.md")).toBe("Unsaved.\n");
});

test("refuses while a merge is in progress", () => {
  using repository = overtakenRepository();
  repository.git("merge", "--no-commit", "--strategy=ours", "main");

  const result = repository.renumber();

  expect(result).toMatchObject({ status: 1, stderr: "Finish or abort the current merge first.\n" });
});

function overtakenRepository() {
  return repositoryWith({
    fork: sdk("0.2.32", "## 0.2.32\n"),
    branch: sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"),
    main: sdk("0.2.33", "## 0.2.33\n\n## 0.2.32\n"),
  });
}

/** A repository on a branch that left `main` at `fork`; each side then commits its own files. */
function repositoryWith({ fork, branch, main }) {
  const folder = mkdtempDisposableSync(join(tmpdir(), "renumber-sdks-"));
  const git = (...args) =>
    execFileSync("git", args, { cwd: folder.path, encoding: "utf8", stdio: "pipe" });
  const write = (files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder.path, path)), { recursive: true });
      writeFileSync(join(folder.path, path), text);
    }
  };
  // The message keeps equal changes on both sides from becoming one commit.
  const commit = (message, files) => {
    write(files);
    git("add", ".");
    git("commit", "--quiet", "--message", message);
  };

  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  // The repository is its own remote, so `origin/main` is its `main`.
  git("remote", "add", "origin", ".");
  commit("Fork", {
    ...packageFiles("web-sdk", "0.1.0"),
    ...packageFiles("create-module", "0.1.0"),
    ...fork,
  });
  git("switch", "--quiet", "--create", "change");
  commit("Branch", branch);
  git("switch", "--quiet", "main");
  commit("Main", main);
  git("switch", "--quiet", "change");

  const read = (path) => readFileSync(join(folder.path, path), "utf8");
  return {
    git,
    read,
    write,
    sdkVersion: () => JSON.parse(read("packages/sdk/package.json")).version,
    renumber: () => spawnSync(process.execPath, [command], { cwd: folder.path, encoding: "utf8" }),
    [Symbol.dispose]: () => folder.remove(),
  };
}

function sdk(version, changelog, fields) {
  return packageFiles("sdk", version, changelog, fields);
}

function packageFiles(name, version, changelog = `## ${version}\n`, fields = {}) {
  const packageJson = { name: `@getbroccoli/${name}`, version, ...fields };
  return {
    [`packages/${name}/package.json`]: `${JSON.stringify(packageJson, null, 2)}\n`,
    [`packages/${name}/CHANGELOG.md`]: `# Changelog\n\n${changelog}`,
  };
}
