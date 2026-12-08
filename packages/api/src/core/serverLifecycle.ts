import type { Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@broccoli/sdk";
import type { EventHandlers } from "@broccoli/sdk/events";
import type { JobHandlers } from "@broccoli/sdk/jobs";

import { CustomFieldDefinitionsRefused } from "./customFields";
import type { Database } from "./db";
import type { GraphqlApi } from "./graphql";
import type { JobOwner } from "./jobs";
import type { Readiness } from "./readiness";

export interface SlotServers {
  jobs: JobHandlers;
  /** Delivered after commit, like the modules' events. */
  events: EventHandlers;
  listen(signal?: AbortSignal): Promise<{ close(): Promise<void> }>;
}

export interface RunningServer {
  url: string;
  /** Stops accepting requests, the jobs and the database; safe to call more than once. */
  stop(): Promise<void>;
}

export function stopOnWriterLoss(
  lost: AbortSignal,
  stopped: AbortSignal,
  stop: RunningServer["stop"],
  readiness: Readiness,
  logger: Logger,
) {
  lost.addEventListener(
    "abort",
    () => {
      if (stopped.aborted) return;
      readiness.markFailed();
      void stop().catch(() => logger.error("Shutdown failed after writer session failure"));
    },
    { once: true },
  );
}

const RETRY_MS = 1_000;

type ServerJobs = { stop(): Promise<void>; drain?(): Promise<void> };

/** Stops what startup opened, even when Apollo fails to stop. */
export async function closeServerResources(
  graphql: GraphqlApi,
  database: Database,
  jobs: ServerJobs,
  owner?: Pick<JobOwner, "close">,
): Promise<void> {
  try {
    await graphql.stop();
  } finally {
    await stopStartupResources(database, jobs, owner);
  }
}

export async function stopStartupResources(
  database: Database,
  jobs: ServerJobs,
  owner?: Pick<JobOwner, "close">,
) {
  try {
    await (jobs.drain?.() ?? jobs.stop());
  } finally {
    try {
      await database.close();
    } finally {
      // A checked-out transaction can outlive an HTTP connection that started it.
      await owner?.close();
    }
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
      stopped.throwIfAborted();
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

/** Cancels supervised slot startup and reaps any listener that finishes after loss. */
export async function listenOwnedSlots(
  open: SlotServers["listen"],
  signal: AbortSignal,
  logger: Logger,
) {
  signal.throwIfAborted();
  const canceled = Promise.withResolvers<never>();
  const abort = () => canceled.reject(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const opening = Promise.resolve().then(() => {
    signal.throwIfAborted();
    return open(signal);
  });
  try {
    const listener = await Promise.race([opening, canceled.promise]);
    signal.throwIfAborted();
    return listener;
  } catch (error) {
    if (signal.aborted) {
      void opening
        .then(
          (listener) => listener.close(),
          () => {},
        )
        .catch(() =>
          logger.error("Late sandbox slot listeners failed to close after startup was canceled"),
        );
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
