import { execFileSync } from "node:child_process";

/** Builds the Fleet module package and returns its absolute archive path and SHA-256 digest. */
export function buildFleetPackage(): { path: string; digest: string } {
  const output = execFileSync("./package.sh", {
    cwd: new URL("../../", import.meta.url),
    encoding: "utf8",
  });
  const result = /^(\/[^\n]+) (sha256:[0-9a-f]{64})\n$/.exec(output);
  if (!result) throw new Error("Fleet packaging did not print the archive path and digest.");
  return { path: result[1]!, digest: result[2]! };
}
