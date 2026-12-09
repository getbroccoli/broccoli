import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const packages = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Scaffolds a module with the packed create-module, as `npm create @getbroccoli/module` does,
 * installs this checkout's built SDKs into it, then type-checks and packages it, in a scratch
 * directory owned by the caller.
 */
export function buildTemplatePackage(): {
  path: string;
  digest: string;
  [Symbol.dispose](): void;
} {
  const folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-template-"));
  try {
    const sdk = pack("sdk", folder.path);
    const webSdk = pack("web-sdk", folder.path);
    const createModule = pack("create-module", folder.path);
    execFileSync("tar", ["-xzf", createModule, "-C", folder.path]);
    const cwd = join(folder.path, "module");
    execFileSync(process.execPath, [join(folder.path, "package/index.mjs"), cwd]);
    // Appended, so any pnpm settings the template ships stay.
    appendFileSync(
      join(cwd, "pnpm-workspace.yaml"),
      `\noverrides:\n  "@getbroccoli/sdk": "file:${sdk}"\n  "@getbroccoli/web-sdk": "file:${webSdk}"\n`,
    );
    execFileSync("pnpm", ["install"], { cwd, stdio: ["ignore", "ignore", "inherit"] });
    execFileSync("pnpm", ["typecheck"], { cwd, stdio: ["ignore", "inherit", "inherit"] });
    const output = execFileSync("pnpm", ["--silent", "package"], { cwd, encoding: "utf8" });
    const result = /^(\/[^\n]+) (sha256:[0-9a-f]{64})\n$/.exec(output);
    if (!result) throw new Error("Template packaging did not print the archive path and digest.");
    return { path: result[1]!, digest: result[2]!, [Symbol.dispose]: () => folder.remove() };
  } catch (error) {
    folder.remove();
    throw error;
  }
}

function pack(name: string, destination: string): string {
  const output = execFileSync("pnpm", ["pack", "--json", "--pack-destination", destination], {
    cwd: join(packages, name),
    encoding: "utf8",
  });
  return (JSON.parse(output) as { filename: string }).filename;
}
