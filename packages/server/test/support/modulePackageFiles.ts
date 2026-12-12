import { type PassThrough, Readable } from "node:stream";
import { sql } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  callMcpTool,
  expect,
  modulePackages,
  storedFileIds,
  type TestEnv,
} from "@getbroccoli/api/testing";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const WEB_SDK_VERSION = (
  JSON.parse(readFileSync(new URL("../../../web-sdk/package.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;

/** Changes the web SDK range in a private copy of the packed artifact. */
export function archiveWithWebSdk(bytes: Buffer, dataDir: string, webSdk: string): Buffer {
  return archiveWithManifest(bytes, dataDir, { webSdk });
}

/** Repackages trusted Example test bytes after changing only the specified manifest fields. */
export function archiveWithManifest(
  bytes: Buffer,
  dataDir: string,
  fields: Record<string, string | undefined>,
): Buffer {
  const cwd = mkdtempSync(join(dataDir, "archive-"));
  const env = { ...process.env, GZIP: undefined, TAR_OPTIONS: undefined };
  execFileSync("tar", ["-xzf", "-"], { cwd, env, input: bytes });
  const path = join(cwd, "broccoli-module.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  writeFileSync(path, JSON.stringify({ ...manifest, ...fields }));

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

export async function expectEmptyUpload(orm: Orm) {
  expect(await storedFileIds(orm)).toEqual([]);
  expect(await orm.select().from(modulePackages)).toEqual([]);
  expect((await orm.execute(sql`select jti from managed_ticket`)).rows).toEqual([]);
}

export async function uploadLink(env: TestEnv, token: string) {
  const result = await callMcpTool(env, token, "sandbox_submit_candidate");
  expect(result.status).toBe(200);
  const {
    result: { structuredContent: link },
  } = (await result.json()) as {
    result: { structuredContent: { uploadUrl: string; command: string; expiresAt: string } };
  };
  expect(link.uploadUrl).toBe(env.url + "/api/module-packages");
  const ticket = /\\n' '([^']+)' \| curl/.exec(link.command)?.[1];
  if (!ticket) throw new Error("Missing upload ticket in command");
  return { url: link.uploadUrl, ticket, command: link.command, expiresAt: link.expiresAt };
}

export function uploadPackage(
  url: string,
  ticket: string,
  body: Buffer<ArrayBuffer>,
  headers: Record<string, string> = {},
  signal: AbortSignal = AbortSignal.timeout(10_000),
) {
  return fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + ticket, "content-type": "application/gzip", ...headers },
    body,
    signal,
  });
}

/** Uploads what `stream` gives, as it arrives. */
export function streamUpload(
  url: string,
  ticket: string,
  stream: PassThrough,
  signal = AbortSignal.timeout(10_000),
) {
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { authorization: "Bearer " + ticket, "content-type": "application/gzip" },
    body: Readable.toWeb(stream) as ReadableStream<Uint8Array<ArrayBuffer>>,
    duplex: "half",
    signal,
  };
  return fetch(url, init);
}
