import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const packages = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Scaffolds a module as `npm create @getbroccoli/module` does, installs this checkout's built SDKs
 * into it and packages it, in a scratch directory owned by the caller.
 */
export function buildTemplatePackage(): {
  path: string;
  digest: string;
  [Symbol.dispose](): void;
} {
  const folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-template-"));
  try {
    const sdk = packSdk("sdk", folder.path);
    const webSdk = packSdk("web-sdk", folder.path);
    const cwd = join(folder.path, "module");
    execFileSync(process.execPath, [join(packages, "create-module/index.mjs"), cwd]);
    // Appended, so any pnpm settings the template ships stay.
    appendFileSync(
      join(cwd, "pnpm-workspace.yaml"),
      `\noverrides:\n  "@getbroccoli/sdk": "file:${sdk}"\n  "@getbroccoli/web-sdk": "file:${webSdk}"\n`,
    );
    execFileSync("pnpm", ["install"], { cwd, stdio: ["ignore", "ignore", "inherit"] });
    const output = execFileSync("./package.sh", { cwd, encoding: "utf8" });
    const result = /^(\/[^\n]+) (sha256:[0-9a-f]{64})\n$/.exec(output);
    if (!result) throw new Error("Template packaging did not print the archive path and digest.");
    return { path: result[1]!, digest: result[2]!, [Symbol.dispose]: () => folder.remove() };
  } catch (error) {
    folder.remove();
    throw error;
  }
}

function packSdk(name: string, destination: string): string {
  const output = execFileSync("pnpm", ["pack", "--json", "--pack-destination", destination], {
    cwd: join(packages, name),
    encoding: "utf8",
  });
  return (JSON.parse(output) as { filename: string }).filename;
}
