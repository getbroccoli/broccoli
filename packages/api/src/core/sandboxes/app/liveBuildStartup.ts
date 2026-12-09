import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { buildManifestInstalled, moduleBuildsRepository } from "../db";
import type { SandboxBuild } from "../domain";
import {
  effectiveLiveBuildOf,
  LiveBuildRefused,
  liveBuildOf,
  type LiveImage,
} from "./buildBaseline";

/** A manifest refusal already logged with a safe reason before startup ends. */
export class LiveBuildStartupError extends Error {}

/** Reads the confirmed selection during an ordinary live boot, before packages or jobs start. */
export async function readStartupLiveBuild({
  orm,
  logger,
  release,
  releaseIdentity,
}: LiveImage & { orm: Orm; logger: Logger }): Promise<SandboxBuild> {
  const image = { release, releaseIdentity };
  for (;;) {
    try {
      if (!(await buildManifestInstalled(orm))) return liveBuildOf(image).build;
      const { build } = await effectiveLiveBuildOf(orm, image);
      const pending = await moduleBuildsRepository(orm).pendingRelease();
      if (pending) throw new LiveBuildRefused("RECOVERY_REQUIRED", pending.id);
      return build;
    } catch (error) {
      stopOnRefusedBuild(error, logger);
      const code = errorCode(error);
      if (!code || !TEMPORARY_DATABASE_FAILURE.test(code)) {
        logger.error({ code }, "Live build manifest could not be read");
        throw new LiveBuildStartupError("Live build manifest could not be read.", { cause: error });
      }
      logger.warn({ code }, "Waiting for live build manifest database");
    }
    await delay(1_000);
  }
}

/** Ends startup with a logged, safe reason when the stored selection refuses this start. */
export function stopOnRefusedBuild(error: unknown, logger: Logger) {
  if (!(error instanceof LiveBuildRefused)) return;
  logger.error({ reason: error.reason, buildId: error.buildId }, "Live build startup refused");
  throw new LiveBuildStartupError(error.message, { cause: error });
}

function errorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  if (error.message === "timeout exceeded when trying to connect") return "ETIMEDOUT";
  return errorCode(error.cause);
}

const TEMPORARY_DATABASE_FAILURE =
  /^(08\w{3}|53300|57P0[123]|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN)$/;
