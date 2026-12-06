import { execFileSync } from "node:child_process";
import { cpSync, mkdtempDisposableSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Builds the example with the workspace packager in a scratch directory owned by the caller. */
export function buildExamplePackage(prepare?: (cwd: string) => void): {
  path: string;
  digest: string;
  [Symbol.dispose](): void;
} {
  const folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-example-"));
  const cwd = folder.path;
  try {
    copyExamplePackage(cwd);
    prepare?.(cwd);
    const output = execFileSync("./package.sh", {
      cwd,
      env: { ...process.env, pnpm_config_verify_deps_before_run: "false" },
      encoding: "utf8",
    });
    const result = /^(\/[^\n]+) (sha256:[0-9a-f]{64})\n$/.exec(output);
    if (!result) throw new Error("Example packaging did not print the archive path and digest.");
    return { path: result[1]!, digest: result[2]!, [Symbol.dispose]: () => folder.remove() };
  } catch (error) {
    folder.remove();
    throw error;
  }
}

function copyExamplePackage(folder: string): void {
  const source = fileURLToPath(new URL("../../", import.meta.url));
  cpSync(source, folder, {
    recursive: true,
    filter: (path) => !["node_modules", "dist", ".turbo"].includes(basename(path)),
  });
  symlinkSync(join(source, "node_modules"), join(folder, "node_modules"), "dir");
}
