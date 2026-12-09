import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Logger } from "@getbroccoli/sdk";

import { recordRefusedPackage } from "../../../core/sandboxes";
import { ModulePackageRefused } from "../domain";
import { createModulePackageLoader, type LoadedModulePackages } from "./modulePackageLoader";

/** What the runner wrote: each package of the run's build, its file named by the digest's hex. */
const selectionSchema = z.array(
  z
    .object({
      moduleId: z.string(),
      version: z.string(),
      digest: z.string(),
      fileId: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
);

/**
 * A sandbox's module packages: the `packages/selection.json` its runner wrote in its data folder,
 * loaded and checked against their digests. Any other mode loads none and never reads the file.
 * A refused package is reported to the runner before the refusal is thrown.
 */
export async function loadSandboxPackages({
  deployment,
  dataDir,
  logger,
}: {
  deployment: { mode: string };
  dataDir: string;
  logger: Logger;
}): Promise<LoadedModulePackages> {
  if (deployment.mode !== "sandbox") return { modules: [], removeStaging: () => Promise.resolve() };
  const folder = join(dataDir, "packages");
  const selection = selectionSchema.parse(
    JSON.parse(await readFile(join(folder, "selection.json"), "utf8")),
  );
  return createModulePackageLoader({
    dataDir,
    readFile: (fileId) => readFile(join(folder, `${fileId}.tgz`)).catch(() => null),
    logger,
  })
    .load(selection)
    .catch(async (error: unknown) => {
      if (error instanceof ModulePackageRefused) {
        const { moduleId, reason } = error;
        await recordRefusedPackage(dataDir, { moduleId, reason }, logger);
      }
      throw error;
    });
}
