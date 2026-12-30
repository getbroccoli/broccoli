import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const command = fileURLToPath(new URL("./renumberSdks.js", import.meta.url));

// A git hook sets these, and they would point the git below at the real repository.
for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete process.env[name];

const FORK = release();
const OURS = release("0.2.33 Ours");
const THEIRS = release("0.2.33 Theirs");

test("puts the branch's entry above main's, under the next number, and commits the merge", () => {
  using repository = repositoryWith({ fork: FORK, branch: OURS, main: THEIRS });

  const result = repository.renumber();

  expect(result.stdout).toBe(
    "sdk            0.2.33 → 0.2.34\nweb-sdk        unchanged\ncreate-module  unchanged\nMerged origin/main.\n",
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
    fork: FORK,
    branch: release(`${versions.branch} Ours`),
    main: release(`${versions.main} Theirs`),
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

test("lists the lines this branch wrote that still name its old number", () => {
  using repository = repositoryWith({
    fork: { ...FORK, "lock.yaml": "a@0.2.33\n" },
    branch: { ...OURS, "guide.md": "Since 0.2.32\nNeeds v0.2.33.\nNot 0.2.331\n" },
    main: { ...THEIRS, "lock.yaml": "a@0.2.33\nb@0.2.33\n" },
  });

  const result = repository.renumber();

  expect(placesListedIn(result)).toEqual(["guide.md:2"]);
});

test("lists a line both sides wrote, such as the template's SDK range", () => {
  const template = { "template.json": '"^0.2.33"\n' };
  using repository = repositoryWith({
    fork: { ...FORK, "template.json": '"^0.2.32"\n' },
    branch: { ...OURS, ...template },
    main: { ...THEIRS, ...template },
  });

  const result = repository.renumber();

  expect(placesListedIn(result)).toEqual(["template.json:1"]);
});

test("lists a line in a file that main renamed", () => {
  const guide = "One.\nTwo.\nThree.\n";
  using repository = repositoryWith({
    fork: { ...FORK, "guide.md": guide },
    branch: { ...OURS, "guide.md": `${guide}Needs 0.2.33.\n` },
    main: THEIRS,
  });
  repository.git("switch", "--quiet", "main");
  repository.git("mv", "guide.md", "moved.md");
  repository.git("commit", "--quiet", "--message", "Rename");
  repository.git("switch", "--quiet", "change");

  const result = repository.renumber();

  expect(placesListedIn(result)).toEqual(["moved.md:4"]);
});

test("lists the lines when git is set to always colour its output", () => {
  using repository = overtakenRepository({ "guide.md": "Needs 0.2.33.\n" });
  repository.git("config", "color.ui", "always");

  const result = repository.renumber();

  expect(placesListedIn(result)).toEqual(["guide.md:1"]);
});

test.each([
  {
    parent: "kept its number",
    branch: ["0.2.34 Ours", "0.2.33 Parent"],
    main: ["0.2.33 Parent"],
    expected: ["0.2.34 Ours", "0.2.33 Parent"],
  },
  {
    parent: "was renumbered",
    branch: ["0.2.34 Ours", "0.2.33 Parent"],
    main: ["0.2.34 Parent", "0.2.33 Theirs"],
    expected: ["0.2.35 Ours", "0.2.34 Parent", "0.2.33 Theirs"],
  },
  {
    parent: "was a minor and another patch followed",
    branch: ["0.3.1 Ours", "0.3.0 Parent"],
    main: ["0.3.1 Theirs", "0.3.0 Parent"],
    expected: ["0.3.2 Ours", "0.3.1 Theirs", "0.3.0 Parent"],
  },
  {
    parent: "was renumbered and holds the only entry",
    branch: ["0.2.33 Parent"],
    main: ["0.2.34 Parent", "0.2.33 Theirs"],
    expected: ["0.2.34 Parent", "0.2.33 Theirs"],
  },
])("releases nothing twice when the merged branch below $parent", ({ branch, main, expected }) => {
  using repository = repositoryWith({
    fork: FORK,
    branch: release(...branch),
    main: release(...main),
  });

  const result = repository.renumber();

  expect(result.status).toBe(0);
  const files = release(...expected);
  expect(Object.keys(files).map(repository.read)).toEqual(Object.values(files));
});

test("moves an entry that repeats the text of an older one", () => {
  const older = "## 0.2.32\n\n- Fixes types.\n";
  using repository = repositoryWith({
    fork: sdk("0.2.32", older),
    branch: sdk("0.2.33", `## 0.2.33\n\n- Fixes types.\n\n${older}`),
    main: sdk("0.2.33", `## 0.2.33\n\n- Theirs.\n\n${older}`),
  });

  repository.renumber();

  expect(repository.sdkVersion()).toBe("0.2.34");
});

test("changes nothing when main took none of the branch's versions", () => {
  using repository = repositoryWith({
    fork: FORK,
    branch: OURS,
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
    fork: { ...FORK, "guide.md": "Old.\n" },
    branch: { ...OURS, "guide.md": "Ours.\n" },
    main: { ...THEIRS, "guide.md": "Theirs.\n" },
  });

  const result = repository.renumber();

  expect(result.status).toBe(1);
  expect(result.stderr).toBe("Resolve these conflicts, then commit the merge:\n  guide.md\n");
  expect(repository.sdkVersion()).toBe("0.2.34");
  expect(repository.git("diff", "--name-only", "--diff-filter=U")).toBe("guide.md\n");
});

test("asks about a changelog conflict that git remembers the answer to", () => {
  using repository = repositoryWith({
    fork: sdk("0.2.32", "## 0.2.32\n\n- Old.\n"),
    branch: sdk("0.2.33", "## 0.2.33\n\n- New.\n\n## 0.2.32\n\n- Ours.\n"),
    main: sdk("0.2.33", "## 0.2.33\n\n- Newer.\n\n## 0.2.32\n\n- Theirs.\n"),
  });
  repository.git("config", "rerere.enabled", "true");
  repository.git("config", "rerere.autoupdate", "true");
  expect(() => repository.git("merge", "main")).toThrow();
  repository.write(sdk("0.2.33", "## 0.2.33\n\n- Both.\n\n## 0.2.32\n\n- Both.\n"));
  repository.git("commit", "--all", "--message", "By hand");
  repository.git("reset", "--hard", "HEAD~");

  const result = repository.renumber();

  expect(result.stderr).toBe(
    "Resolve these conflicts, then commit the merge:\n  packages/sdk/CHANGELOG.md\n",
  );
});

test("says what it changed even when the commit fails", () => {
  using repository = overtakenRepository();
  repository.git("config", "commit.gpgsign", "true");
  repository.git("config", "gpg.format", "openpgp");
  repository.git("config", "gpg.program", "false");

  const result = repository.renumber();

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("git commit failed");
  expect(result.stdout).toContain("0.2.33 → 0.2.34");
});

test.each([
  {
    refused: "a raised version without its entry",
    changelog: "## 0.2.32\n",
    message: 'packages/sdk/CHANGELOG.md has no "## 0.2.33" entry.\n',
  },
  {
    refused: "two new entries",
    changelog: "## 0.2.33\n\n- Ours.\n\n## 0.2.33-beta\n\n- Ours too.\n\n## 0.2.32\n",
    message:
      "packages/sdk/CHANGELOG.md adds 2 entries. One pull request publishes one version, so make them one.\n",
  },
])("refuses $refused, changing nothing", ({ changelog, message }) => {
  using repository = repositoryWith({
    fork: FORK,
    branch: sdk("0.2.33", changelog),
    main: THEIRS,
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

function placesListedIn({ stdout }) {
  return [...stdout.matchAll(/^Still says 0\.2\.33: (.+)$/gm)].map(([, place]) => place);
}

function overtakenRepository(branchFiles) {
  return repositoryWith({
    fork: FORK,
    branch: { ...OURS, ...branchFiles },
    main: THEIRS,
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

/** The SDK with these changelog entries, such as "0.2.33 Ours", above the one of 0.2.32. */
function release(...entries) {
  const sections = [...entries, "0.2.32 Old"].map((entry) => {
    const [version, text] = entry.split(" ");
    return { version, text: `## ${version}\n\n- ${text}.\n` };
  });
  return sdk(sections[0].version, sections.map(({ text }) => text).join("\n"));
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
