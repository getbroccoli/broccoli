import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Logger } from "@getbroccoli/sdk";

import { recordRefusedPackage } from "../../../core/sandboxes";
import { ModulePackageRefused } from "../domain";
import { ModuleDefinitionInvalid } from "../../../utils";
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
  if (deployment.mode !== "sandbox")
    return { modules: [], refused: [], removeStaging: () => Promise.resolve() };
  const folder = join(dataDir, "packages");
  const selection = await readSelection(folder);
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

/**
 * Reports the selected package whose definition the start checks refused, with the problems of
 * every selected package, which name only what the packages declare. Reports nothing for any
 * other error, or when a module the build always runs has problems too.
 */
export async function reportRefusedDefinition(
  dataDir: string,
  error: unknown,
  logger: Logger,
): Promise<{ moduleId: string; reason: string } | undefined> {
  if (!(error instanceof ModuleDefinitionInvalid)) return;
  const selection = await readSelection(join(dataDir, "packages")).catch(() => []);
  const selected = new Set(selection.map(({ moduleId }) => moduleId));
  // A built-in module's problem is the build's fault, which the package's author cannot fix.
  if (error.problems.some(({ moduleId }) => !selected.has(moduleId))) return;
  const refusal = { moduleId: error.problems[0]!.moduleId, reason: "DEFINITION_INVALID" };
  await recordRefusedPackage(
    dataDir,
    {
      ...refusal,
      problems: error.problems.map(({ message }) => message),
    },
    logger,
  );
  return refusal;
}

async function readSelection(folder: string) {
  return selectionSchema.parse(JSON.parse(await readFile(join(folder, "selection.json"), "utf8")));
}
