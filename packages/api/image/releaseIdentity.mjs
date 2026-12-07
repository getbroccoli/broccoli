import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, realpath, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

/** Hashes the shipped files, their paths and loader links independently of the staging root. */
export async function describeImage(
  appDirectory,
  { platform, runtimeBase, postgresClient, installedPackages },
) {
  const roots = ["server", "web"];
  const root = await realpath(appDirectory);
  const format = {
    formatVersion: 1,
    platform,
    runtimeBase,
    postgresClient,
    installedPackagesDigest: installedPackageDigest(installedPackages),
  };
  const hash = createHash("sha256").update(JSON.stringify(format));

  async function include(path) {
    const file = join(root, path);
    const stat = await lstat(file);
    const mode = stat.mode & 0o7777;
    if (stat.isSymbolicLink()) {
      const target = relative(root, await realpath(file));
      if (!roots.includes(target.split("/")[0])) {
        throw new Error(`Loader link leaves the shipped app: ${path}`);
      }
      hash.update(JSON.stringify([path, "link", target]));
    } else if (stat.isDirectory()) {
      hash.update(JSON.stringify([path, "directory", mode]));
      for (const name of (await readdir(file)).sort()) await include(join(path, name));
    } else if (stat.isFile()) {
      const bytes = createHash("sha256");
      for await (const chunk of createReadStream(file)) bytes.update(chunk);
      hash.update(JSON.stringify([path, "file", mode, bytes.digest("hex")]));
    } else {
      throw new Error(`Unsupported shipped entry: ${path}`);
    }
  }

  for (const path of roots) await include(path);
  return { ...format, identity: `sha256:${hash.digest("hex")}` };
}

function installedPackageDigest(input) {
  const packages = new Map();
  for (const row of input.split("\n")) {
    if (
      !row ||
      /^(?:not-installed|config-files|half-installed|unpacked|half-configured|triggers-awaited|triggers-pending)\t/.test(
        row,
      )
    )
      continue;
    const installed =
      /^installed\t([a-z0-9][a-z0-9+.-]*)\t([a-z0-9][a-z0-9-]*)\t([0-9A-Za-z.+:~-]+)$/.exec(row);
    if (!installed) throw new Error("Invalid installed package inventory");
    const [, name, architecture, version] = installed;
    const key = `${name}\t${architecture}`;
    if (packages.has(key)) throw new Error("Duplicate installed package");
    packages.set(key, version);
  }
  if (!packages.size) throw new Error("Empty installed package inventory");
  const canonical = [...packages]
    .map(([key, version]) => `${key}\t${version}\n`)
    .sort()
    .join("");
  return `sha256:${createHash("sha256").update(canonical).digest("hex")}`;
}

if (import.meta.main) {
  const [, , platform, runtimeReference, postgresClient] = process.argv;
  const runtimeBase = runtimeReference?.match(/^[^@\s]+@(sha256:[0-9a-f]{64})$/)?.[1];
  if (
    !["linux/amd64", "linux/arm64", "linux/arm64/v8"].includes(platform) ||
    !runtimeBase ||
    !postgresClient
  ) {
    throw new Error("Missing or unsupported release packaging pins");
  }
  const installedPackages = execFileSync(
    "dpkg-query",
    ["-W", "-f=${db:Status-Status}\\t${Package}\\t${Architecture}\\t${Version}\\n"],
    { encoding: "utf8" },
  );
  const descriptor = await describeImage("/app", {
    platform,
    runtimeBase,
    postgresClient,
    installedPackages,
  });
  await writeFile("/app/release-identity.json", JSON.stringify(descriptor) + "\n", {
    flag: "wx",
    mode: 0o444,
  });
}
