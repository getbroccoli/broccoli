import type { Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@broccoli/sdk";

import { CustomFieldDefinitionsRefused } from "./customFields";
import type { Database } from "./db";
import type { GraphqlApi } from "./graphql";
import type { Readiness } from "./readiness";

const RETRY_MS = 1_000;

/** Stops what startup opened, even when Apollo fails to stop. */
export async function closeServerResources(
  graphql: GraphqlApi,
  database: Database,
  jobs?: { stop(): Promise<void> },
): Promise<void> {
  try {
    await graphql.stop();
  } finally {
    await stopStartupResources(database, jobs);
  }
}

export async function stopStartupResources(database: Database, jobs?: { stop(): Promise<void> }) {
  try {
    await jobs?.stop();
  } finally {
    await database.close();
  }
}

/**
 * Loads custom fields and starts the jobs, which need the migrated database, retrying until they
 * succeed; ready after both. Custom fields that would lose data stop the start for good: retrying cannot help.
 */
export async function finishStart(
  readiness: Readiness,
  logger: Logger,
  stopped: AbortSignal,
  steps: () => Promise<void>,
): Promise<void> {
  while (!stopped.aborted) {
    try {
      await steps();
      readiness.markStarted();
      return;
    } catch (error) {
      if (stopped.aborted) return;
      readiness.markFailed();
      if (error instanceof CustomFieldDefinitionsRefused) {
        const { moduleId, fieldId } = error;
        logger.error(
          { err: error, moduleId, fieldId },
          "Custom fields refused; not ready, not retrying",
        );
        return;
      }
      logger.error({ err: error }, "Start failed; not ready, retrying");
    }
    await delay(RETRY_MS, undefined, { signal: stopped }).catch(() => {});
  }
}

export function listen(server: Server, port: number, host?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}
