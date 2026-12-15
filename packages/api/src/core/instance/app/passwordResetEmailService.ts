import { createHash } from "node:crypto";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { JobHandlers, JobQueue } from "@getbroccoli/sdk/jobs";
import type { SecretBox } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { MailRefusedError } from "../../../integrations/mail";
import { readPasswordUserEmail, readUserEmail } from "../db";
import type { MailSettingsService } from "./mailSettingsService";
import { PASSWORD_RESET_TEMPLATE } from "./passwordReset.email";

/**
 * Emails the link of Better Auth's password reset, from a job so every address answers alike and
 * a failed send retries. Outside a sandbox only a user with a password or managed sign-in account
 * gets one; a sandbox captures reset mail for any user. Only while the instance sends email.
 */
export interface PasswordResetEmailService {
  /** Better Auth's `sendResetPassword`, as the system: queues the email, or does nothing. */
  queue: (ctx: SecurityContext, user: { id: string }, token: string) => Promise<void>;
  /** Sends the queued email. */
  jobs: JobHandlers;
}

/** One reset email; the token is encrypted, so the job queue never holds it in plain text. */
export interface PasswordResetEmailJob {
  userId: string;
  encryptedToken: string;
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "instance.sendPasswordResetEmail": PasswordResetEmailJob;
  }
}

export function createPasswordResetEmailService({
  orm,
  transact,
  jobs,
  secretBox,
  mailSettings,
  logger,
  anyUser = false,
}: {
  orm: Orm;
  transact: Transact;
  jobs: JobQueue;
  secretBox: SecretBox;
  mailSettings: MailSettingsService;
  logger: Logger;
  /** A sandbox has no password sign-in and a copy no accounts, so its reset mail needs only the user. */
  anyUser?: boolean;
}): PasswordResetEmailService {
  // The job runs on its own.
  const system = PrincipalSecurityContext.system();
  const readEmail = anyUser ? readUserEmail : readPasswordUserEmail;
  return {
    queue: async (ctx, user, token) => {
      ctx.require("MANAGE_WORKSPACE");
      if ((await mailSettings.readMailer(system)) === null) {
        return;
      }
      // Outside a sandbox, a user with neither account, such as the demo's owner, would gain one.
      if ((await readEmail(orm, user.id)) === null) {
        return;
      }
      await transact((tx) =>
        jobs.send(tx, "instance.sendPasswordResetEmail", {
          userId: user.id,
          encryptedToken: secretBox.encrypt(token),
        }),
      );
      logger.info({ userId: user.id }, "Password reset email queued");
    },

    jobs: {
      "instance.sendPasswordResetEmail": {
        run: async ({ userId, encryptedToken }) => {
          const email = await readEmail(orm, userId);
          const saved = await mailSettings.readMailer(system);
          if (email === null) {
            logger.info({ userId }, "Password reset email dropped: no eligible account");
            return;
          }
          if (saved === null) {
            logger.info({ userId }, "Password reset email dropped: no email chosen");
            return;
          }
          const token = secretBox.decrypt(encryptedToken);
          try {
            const { messageId } = await saved.mailer.send({
              template: PASSWORD_RESET_TEMPLATE,
              values: {
                resetLink: `${saved.linkOrigin}/reset-password#${token}`,
                recipient: email,
              },
              to: email,
              fromName: "Broccoli",
              idempotencyKey: createHash("sha256").update(token).digest("hex"),
            });
            logger.info({ userId, messageId }, "Password reset email sent");
          } catch (error) {
            if (!(error instanceof MailRefusedError) || error.retryable) {
              throw error;
            }
            logger.warn({ userId, kind: error.message }, "Password reset email refused");
          }
        },
        onFailed: ({ userId }) => {
          logger.error({ userId }, "Password reset email failed after retries");
          return Promise.resolve();
        },
      },
    },
  };
}
