import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";

import { CustomFieldDefinitionsRefused } from "./customFields";
import type { Readiness } from "./readiness";

const RETRY_MS = 1_000;

/**
 * Loads custom fields and starts the jobs, which need the migrated database, retrying until they
 * succeed; ready after both. Custom fields that would lose data stop the start for good: retrying cannot help.
 */
export async function finishStart(
  readiness: Readiness,
  logger: Logger,
  stopped: AbortSignal,
  steps: () => Promise<void>,
  onStarted?: () => Promise<void>,
): Promise<void> {
  const ready = await retryStart(
    readiness,
    logger,
    stopped,
    async () => {
      await steps();
      stopped.throwIfAborted();
    },
    true,
  );
  if (!ready) return;
  await retryStart(
    readiness,
    logger,
    stopped,
    async () => {
      await onStarted?.();
      stopped.throwIfAborted();
      readiness.markStarted();
    },
    false,
  );
}

async function retryStart(
  readiness: Readiness,
  logger: Logger,
  stopped: AbortSignal,
  work: () => Promise<void>,
  stopOnRefusedCustomFields: boolean,
): Promise<boolean> {
  while (!stopped.aborted) {
    try {
      await work();
      return true;
    } catch (error) {
      if (stopped.aborted) return false;
      readiness.markFailed();
      if (stopOnRefusedCustomFields && error instanceof CustomFieldDefinitionsRefused) {
        const { moduleId, fieldId } = error;
        logger.error(
          { err: error, moduleId, fieldId },
          "Custom fields refused; not ready, not retrying",
        );
        return false;
      }
      logger.error({ err: error }, "Start failed; not ready, retrying");
    }
    await delay(RETRY_MS, undefined, { signal: stopped }).catch(() => {});
  }
  return false;
}
