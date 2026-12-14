import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";

import { MailRefusedError, type Mailer } from "../../../integrations/mail";
import { moduleOffRepository } from "../db";
import { moduleNameOf, type ModuleOffRow } from "../domain";
import { MODULE_STOPPED_TEMPLATE } from "./moduleStopped.email";

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "moduleOff.emailStoppedModules": Record<never, never>;
  }
}

export interface StoppedModuleEmailsDependencies {
  orm: Orm;
  logger: Logger;
  /** The owner's email, or null before setup. */
  readOwnerEmail: () => Promise<string | null>;
  /** The instance's mailer and its link origin; null while it sends no email. */
  readMailer: () => Promise<{ mailer: Mailer; linkOrigin: string } | null>;
}

/**
 * Every 5 minutes, as the system: emails the owner once for each module that stopped working.
 * A start that fails exits before it could send, so the next start that serves sends it.
 */
export function stoppedModuleEmailsJob(dependencies: StoppedModuleEmailsDependencies): JobHandlers {
  const { logger } = dependencies;
  return {
    "moduleOff.emailStoppedModules": {
      schedule: { cron: "*/5 * * * *", timeZone: "Europe/London", payload: {} },
      run: () => emailStoppedModules(dependencies),
      onFailed: () => {
        logger.error("Stopped module emails not sent: every attempt failed");
        return Promise.resolve();
      },
    },
  };
}

async function emailStoppedModules({
  orm,
  logger,
  readOwnerEmail,
  readMailer,
}: StoppedModuleEmailsDependencies): Promise<void> {
  const repository = moduleOffRepository(orm);
  const unnotified = [...(await repository.readAll()).values()].filter(
    (row) => row.cause === "stopped_working" && row.notifiedAt === null,
  );
  if (unnotified.length === 0) return;
  const [email, saved] = await Promise.all([readOwnerEmail(), readMailer()]);
  if (email === null || saved === null) return;
  for (const row of unnotified) {
    await emailOne(row, { mailer: saved.mailer, linkOrigin: saved.linkOrigin, email, logger });
    await repository.markNotified(row.moduleId);
  }
}

async function emailOne(
  row: ModuleOffRow,
  {
    mailer,
    linkOrigin,
    email,
    logger,
  }: { mailer: Mailer; linkOrigin: string; email: string; logger: Logger },
): Promise<void> {
  const { moduleId, reason, offAt } = row;
  try {
    const { messageId } = await mailer.send({
      template: MODULE_STOPPED_TEMPLATE,
      values: {
        moduleName: moduleNameOf(moduleId),
        reason: reason ?? "start_failed",
        modulesLink: `${linkOrigin}/settings/modules`,
        recipient: email,
      },
      to: email,
      fromName: "Broccoli",
      idempotencyKey: `module-stopped:${moduleId}:${offAt.toISOString()}`,
    });
    logger.info({ moduleId, reason, messageId }, "Stopped module email sent");
  } catch (error) {
    if (!(error instanceof MailRefusedError) || error.retryable) throw error;
    logger.warn({ moduleId, kind: error.message }, "Stopped module email refused");
  }
}
