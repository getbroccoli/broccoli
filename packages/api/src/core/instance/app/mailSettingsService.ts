import { randomUUID } from "node:crypto";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { Deployment } from "../../env";
import {
  createCaptureMailer,
  createMailer,
  createRelayMailer,
  type MailCapture,
  MailRefusedError,
  type Mailer,
  type MailTransport,
  type SmtpServer,
  verifySmtpServer,
} from "../../../integrations/mail";
import { instanceRepository, type InstanceRepository, type MailSender } from "../db";
import {
  decideMailSettings,
  DEFAULT_MAIL_SOURCE,
  type MailChoice,
  type MailConfig,
  type MailHosting,
} from "../domain";
import { TEST_EMAIL_TEMPLATE } from "./mailTest.email";

/**
 * How an instance sends email: the owner's SMTP server or Resend key, else Broccoli's relay on a
 * managed instance and no email on a self-hosted one.
 */
export interface MailSettingsService {
  /** The saved choice; null in a sandbox. */
  read: (ctx: SecurityContext) => Promise<MailConfig | null>;
  /** Checks the choice, then saves it with the origin its links use; a sandbox refuses. */
  save: (ctx: SecurityContext, choice: MailChoice, linkOrigin: string) => Promise<MailConfig>;
  /** Development startup chooses Mailpit once and keeps its links on the current dev port. */
  configureDevelopmentMail: (ctx: SecurityContext, linkOrigin: string) => Promise<void>;
  /** Sends the caller a test email through the owner's own provider. */
  sendTestEmail: (ctx: SecurityContext) => Promise<void>;
  /** How this instance sends email now; null without email. Joins `db` when it is a transaction. */
  readMailer: (ctx: SecurityContext, db?: Orm | Tx) => Promise<InstanceMailer | null>;
}

/** A mailer and the origin its links use. */
export interface InstanceMailer {
  mailer: Mailer;
  linkOrigin: string;
  /** Whether Broccoli's relay sends it, as "<sender> via Broccoli", accepting only the instance's own links. */
  sendsThroughBroccoli: boolean;
}

/** The mail integration, which use-case tests replace with a fake. */
export interface MailIntegration {
  createMailer: (transport: MailTransport, origin: string) => Mailer;
  createRelayMailer: (relay: { url: string; credential: string }) => Mailer;
  verifySmtpServer: (server: SmtpServer) => Promise<void>;
}

export function createMailSettingsService({
  orm,
  transact,
  secretBox,
  deployment,
  logger,
  resendApiUrl,
  mail = { createMailer, createRelayMailer, verifySmtpServer },
  captureMail,
}: {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  deployment: Deployment;
  logger: Logger;
  /** Resend's API, `https://api.resend.com` in production. */
  resendApiUrl: string;
  mail?: MailIntegration;
  /** Where a sandbox keeps the mail its jobs send; only a sandbox has one. */
  captureMail?: MailCapture;
}): MailSettingsService {
  // `SELF_HOSTED_PUBLIC_URL` wins over the origin the owner saved from.
  const publicOrigin =
    deployment.mode === "self_hosted" && deployment.publicUrl
      ? new URL(deployment.publicUrl).origin
      : null;
  const requiresTls = deployment.mode === "managed";

  return {
    read: async (ctx) => {
      ctx.require("MANAGE_WORKSPACE");
      return deployment.mode === "sandbox" ? null : readConfig(orm, deployment.mode);
    },

    save: async (ctx, choice, linkOrigin) => {
      ctx.requireOwnIdentity();
      ctx.require("MANAGE_WORKSPACE");
      if (deployment.mode === "sandbox") {
        throw new ApplicationError("CONFLICT", "A sandbox sends no email.");
      }
      const hosting = deployment.mode;
      const change = decideMailSettings(choice, await readConfig(orm, hosting), hosting);
      if (change.source === "smtp_server" && typeof change.secret === "string") {
        await checkSmtpServer(mail, { url: change.secret, requiresTls }, logger);
      }
      await transact(async (tx) => {
        const repository = instanceRepository(tx);
        await repository.lockInstance();
        // Another save may have changed the source since the check; a kept secret must still be its own.
        const locked = decideMailSettings(choice, await readConfig(tx, hosting), hosting);
        await repository.storeMailSettings({
          source: locked.source,
          from: locked.from,
          encryptedSecret:
            locked.secret === undefined
              ? (await repository.readMailSender()).encryptedSecret
              : locked.secret === null
                ? null
                : secretBox.encrypt(locked.secret),
          linkOrigin: publicOrigin ?? linkOrigin,
        });
      });
      logger.info({ mailSource: change.source }, "Mail choice saved");
      return readConfig(orm, hosting);
    },

    configureDevelopmentMail: async (ctx, linkOrigin) => {
      ctx.requireSystem();
      if (deployment.mode !== "self_hosted") return;
      if ((await instanceRepository(orm).readInstance()).mailSource === null) {
        await checkSmtpServer(mail, { url: MAILPIT_URL, requiresTls }, logger);
      }
      await transact(async (tx) => {
        const repository = instanceRepository(tx);
        const instance = await repository.lockInstance();
        if (instance.mailSource === null) {
          await repository.storeMailSettings({
            source: "smtp_server",
            from: "people@example.com",
            encryptedSecret: secretBox.encrypt(MAILPIT_URL),
            linkOrigin,
          });
        } else if (instance.mailSource === "smtp_server") {
          const saved = await repository.readMailSender();
          if (saved.encryptedSecret && secretBox.decrypt(saved.encryptedSecret) === MAILPIT_URL) {
            await repository.storeMailSettings({ ...saved, source: "smtp_server", linkOrigin });
          }
        }
      });
    },

    sendTestEmail: async (ctx) => {
      ctx.require("MANAGE_WORKSPACE");
      const caller = ctx.user;
      const saved = deployment.mode === "sandbox" || caller === null ? null : await readMailer(ctx);
      if (caller === null || saved === null || saved.sendsThroughBroccoli) {
        throw new ApplicationError("CONFLICT", "Set up an SMTP server or Resend first.");
      }
      try {
        const { messageId } = await saved.mailer.send({
          template: TEST_EMAIL_TEMPLATE,
          values: { recipient: caller.email },
          to: caller.email,
          fromName: "Broccoli",
          idempotencyKey: randomUUID(),
        });
        logger.info({ messageId }, "Test email sent");
      } catch (error) {
        throw testEmailRefusal(error, logger);
      }
    },

    readMailer,
  };

  async function readMailer(ctx: SecurityContext, db: Orm | Tx = orm) {
    ctx.require("MANAGE_WORKSPACE");
    if (deployment.mode === "sandbox") return captureMailer(captureMail);
    const parts = { secretBox, mail, resendApiUrl, requiresTls };
    const repository = instanceRepository(db);
    const sender = await repository.readMailSender();
    if (deployment.mode === "managed") {
      return managedMailer(repository, sender, { ...parts, relayUrl: deployment.mailRelayUrl });
    }
    // A choice is always saved with an origin; the fallback only satisfies the type.
    return providerMailer(sender, publicOrigin ?? sender.linkOrigin ?? "", parts);
  }
}

/** The saved choice, else the default of who runs the instance. */
async function readConfig(db: Orm | Tx, hosting: MailHosting): Promise<MailConfig> {
  const saved = await instanceRepository(db).readMailSettings();
  return { ...saved, source: saved.source ?? DEFAULT_MAIL_SOURCE[hosting] };
}

const MAILPIT_URL = "smtp://mailpit:1025";

/** A sandbox keeps every email it sends in its own database; links stay root-relative. */
function captureMailer(captureMail: MailCapture | undefined): InstanceMailer {
  if (!captureMail) throw new Error("A sandbox captures its mail but has no capture store.");
  return {
    mailer: createCaptureMailer(captureMail),
    linkOrigin: "",
    sendsThroughBroccoli: false,
  };
}

/** What builds an instance's mailers. */
interface MailerParts {
  secretBox: SecretBox;
  mail: MailIntegration;
  resendApiUrl: string;
  requiresTls: boolean;
}

/** The owner's own provider, else Broccoli's relay; links always use the assigned address. */
async function managedMailer(
  repository: InstanceRepository,
  sender: MailSender,
  { relayUrl, ...parts }: MailerParts & { relayUrl: string },
): Promise<InstanceMailer | null> {
  const { assignment } = await repository.readInstance();
  if (!assignment) return null;
  const linkOrigin = assignment.publicOrigin;
  if (sender.source !== null && sender.source !== DEFAULT_MAIL_SOURCE.managed) {
    return providerMailer(sender, linkOrigin, parts);
  }
  const encryptedCredential = await repository.readInstanceCredential();
  if (encryptedCredential === null) return null;
  const credential = parts.secretBox.decrypt(encryptedCredential);
  return {
    mailer: parts.mail.createRelayMailer({ url: relayUrl, credential }),
    linkOrigin,
    sendsThroughBroccoli: true,
  };
}

/** The owner's own provider; null for No email. */
function providerMailer(
  { source, from, encryptedSecret }: MailSender,
  linkOrigin: string,
  { secretBox, mail, resendApiUrl, requiresTls }: MailerParts,
): InstanceMailer | null {
  if (from === null || encryptedSecret === null) return null;
  const secret = secretBox.decrypt(encryptedSecret);
  const transport: MailTransport =
    source === "smtp_server"
      ? { kind: source, url: secret, from, requiresTls }
      : { kind: "resend_api", apiUrl: resendApiUrl, key: secret, from };
  return {
    mailer: mail.createMailer(transport, linkOrigin),
    linkOrigin,
    sendsThroughBroccoli: false,
  };
}

/** Longest provider reason shown to the owner. */
const MAX_REASON_LENGTH = 300;

async function checkSmtpServer(
  mail: MailIntegration,
  server: SmtpServer,
  logger: Logger,
): Promise<void> {
  try {
    await mail.verifySmtpServer(server);
  } catch (error) {
    if (!(error instanceof MailRefusedError)) {
      throw error;
    }
    logger.warn({ kind: error.message, retryable: error.retryable }, "SMTP server check refused");
    throw error.retryable
      ? new ApplicationError("UNAVAILABLE", "The mail server could not be reached. Try again.")
      : invalidInput([{ field: "secret", code: "rejected" }]);
  }
}

function testEmailRefusal(error: unknown, logger: Logger): unknown {
  if (!(error instanceof MailRefusedError)) {
    return error;
  }
  logger.warn({ kind: error.message, retryable: error.retryable }, "Test email refused");
  const reason = (error.providerReason ?? error.message).slice(0, MAX_REASON_LENGTH);
  // The provider's reason is the message, for the owner who chose the provider.
  return new ApplicationError("UNAVAILABLE", reason);
}
