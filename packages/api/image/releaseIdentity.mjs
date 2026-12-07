import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, realpath, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

/** Hashes the shipped files, their paths and loader links independently of the staging root. */
export async function describeImage(appDirectory, { platform, runtimeBase, postgresClient }) {
  const roots = ["server", "web"];
  const root = await realpath(appDirectory);
  const format = { formatVersion: 1, platform, runtimeBase, postgresClient };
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

if (import.meta.main) {
  const [, , platform, postgresClient] = process.argv;
  const runtimeBase = {
    "linux/amd64": "sha256:51b1100cc2a83d370c6a60952e3f2989c8a43159d0e38586e090f3b3326efefd",
    "linux/arm64": "sha256:ba6b7d0ee561d9d49deb99e2b93c98632cc287b6cca1a6b18d66127054efa4dc",
    "linux/arm64/v8": "sha256:ba6b7d0ee561d9d49deb99e2b93c98632cc287b6cca1a6b18d66127054efa4dc",
  }[platform];
  if (!runtimeBase || !postgresClient) throw new Error("Missing release packaging pins");
  const descriptor = await describeImage("/app", { platform, runtimeBase, postgresClient });
  await writeFile("/app/release-identity.json", JSON.stringify(descriptor) + "\n", {
    flag: "wx",
    mode: 0o444,
  });
}
