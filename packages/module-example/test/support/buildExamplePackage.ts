import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Builds the example with the same packager as the explicit workspace command. */
export function buildExamplePackage(cwd = examplePackageDirectory()): {
  path: string;
  digest: string;
} {
  const output = execFileSync("./package.sh", {
    cwd,
    env: { ...process.env, pnpm_config_verify_deps_before_run: "false" },
    encoding: "utf8",
  });
  const result = /^(\/[^\n]+) (sha256:[0-9a-f]{64})\n$/.exec(output);
  if (!result) throw new Error("Example packaging did not print the archive path and digest.");
  return { path: result[1]!, digest: result[2]! };
}

export function examplePackageDirectory(): string {
  const source = fileURLToPath(new URL("../../", import.meta.url));
  const folder = mkdtempSync(join((scratchRoot ??= packageScratchRoot()), "build-"));
  cpSync(source, folder, {
    recursive: true,
    filter: (path) => !["node_modules", "dist"].includes(basename(path)),
  });
  symlinkSync(join(source, "node_modules"), join(folder, "node_modules"), "dir");
  return folder;
}

let scratchRoot: string | undefined;

function packageScratchRoot(): string {
  const folder = mkdtempSync(join(tmpdir(), "broccoli-example-"));
  process.once("exit", () => rmSync(folder, { recursive: true, force: true }));
  return folder;
}
