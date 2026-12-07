import { lstatSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { packagedReleaseIdentity } from "../domain";

const DESCRIPTOR = "/app/release-identity.json";
const PACKAGED_PATHS = [DESCRIPTOR, "/app/server", "/app/web"];

/** Reads the app image's evidence only when the trusted entry and trees come from that image. */
export function loadPackagedReleaseIdentity(entry: string, webDir: string | undefined) {
  if (webDir !== "/app/web" || !fileURLToPath(entry).startsWith("/app/server/dist/")) return;
  try {
    const stat = lstatSync(DESCRIPTOR);
    if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o222) !== 0 || stat.size > 4096) return;
    const mounts = readFileSync("/proc/self/mountinfo", "utf8");
    if (!mounts || mounts.split("\n").some(shadowsPackagedPath)) return;
    return packagedReleaseIdentity(JSON.parse(readFileSync(DESCRIPTOR, "utf8")));
  } catch {
    return undefined;
  }
}

function shadowsPackagedPath(row: string): boolean {
  const mount = row.split(" ")[4];
  return (
    mount !== undefined &&
    mount !== "/" &&
    PACKAGED_PATHS.some(
      (path) => path === mount || path.startsWith(`${mount}/`) || mount.startsWith(`${path}/`),
    )
  );
}
