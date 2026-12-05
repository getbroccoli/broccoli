import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Changes the web SDK range in a private copy of the packed artifact. */
export function archiveWithWebSdk(bytes: Buffer, dataDir: string, webSdk: string): Buffer {
  const cwd = mkdtempSync(join(dataDir, "archive-"));
  const env = { ...process.env, GZIP: undefined, TAR_OPTIONS: undefined };
  execFileSync("tar", ["-xzf", "-"], { cwd, env, input: bytes });
  const path = join(cwd, "broccoli-module.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  writeFileSync(path, JSON.stringify({ ...manifest, webSdk }));

  return execFileSync(
    "tar",
    [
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
    { cwd, env },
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
