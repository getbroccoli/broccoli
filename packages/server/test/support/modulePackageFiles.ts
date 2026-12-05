import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Changes the web SDK range in a private copy of the packed artifact. */
export function archiveWithWebSdk(bytes: Buffer, dataDir: string, webSdk: string): Buffer {
  const cwd = mkdtempSync(join(dataDir, "archive-"));
  execFileSync("tar", ["-xzf", "-"], { cwd, input: bytes });
  const path = join(cwd, "broccoli-module.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  writeFileSync(path, JSON.stringify({ ...manifest, webSdk }));

  return execFileSync(
    "env",
    [
      "-u",
      "GZIP",
      "-u",
      "TAR_OPTIONS",
      "tar",
      "--format=gnu",
      "--sort=name",
      "--mtime=@0",
      "--owner=0",
      "--group=0",
      "--numeric-owner",
      "--mode=a+rX,go-w",
      "--use-compress-program=gzip -n",
      "-cf",
      "-",
      "broccoli-module.json",
      "server",
      "web",
      "drizzle",
    ],
    { cwd },
  );
}

export function digestOf(content: Buffer) {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}

export function loadFolders(dataDir: string) {
  const parent = join(dataDir, "module-packages");
  if (!existsSync(parent)) return [];
  return readdirSync(parent)
    .filter((name) => name.startsWith("load-"))
    .map((name) => join(parent, name));
}
