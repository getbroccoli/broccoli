// Fails when a packed npm package is missing a file its exports or bin declare.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scratch = mkdtempSync(join(tmpdir(), "packed-exports-"));
let failed = false;
try {
  for (const dir of ["sdk", "web-sdk", "create-module"]) {
    const cwd = join(process.cwd(), "packages", dir);
    const manifest = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    const packed = JSON.parse(
      execFileSync("pnpm", ["pack", "--json", "--pack-destination", scratch], {
        cwd,
        encoding: "utf8",
      }),
    );
    const members = new Set(
      execFileSync("tar", ["-tzf", packed.filename ?? packed[0].filename], { encoding: "utf8" })
        .split("\n")
        .map((name) => name.replace(/^package\//, ""))
        .filter((name) => name && !name.endsWith("/")),
    );
    for (const [label, target] of strings(manifest.exports).concat(strings(manifest.bin, "bin"))) {
      const file = target.replace(/^\.\//, "");
      if (!file.includes("*") && members.has(file)) continue;
      console.log(
        `::error::${manifest.name} ${label}: ${file}${file.includes("*") ? " is unsupported" : ""}`,
      );
      failed = true;
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
if (failed) process.exit(1);

function strings(value, label = "") {
  if (typeof value === "string") return [[label, value]];
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => strings(child, `${label} ${key}`.trim()));
}
