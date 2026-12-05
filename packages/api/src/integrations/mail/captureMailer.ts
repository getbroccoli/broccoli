import type { Mailer } from "./mailer";
import { renderEmail } from "./renderEmail";

/** A rendered email as a sandbox keeps it: its plain text, never its HTML. */
export interface CapturedMailInput {
  idempotencyKey: string;
  /** The email template's own name, such as `task_assigned`. */
  template: string;
  to: string;
  fromName: string;
  subject: string;
  text: string;
}

/** Stores one captured email and returns its id; a retried key returns the kept row's id. */
export type MailCapture = (mail: CapturedMailInput) => Promise<string>;

/**
 * A sandbox's mailer: renders each email and hands its plain text to `capture` instead of a
 * provider, so no email leaves the sandbox. Links stay as the template wrote them.
 */
export function createCaptureMailer(capture: MailCapture): Mailer {
  return {
    async send({ template, values, to, fromName, idempotencyKey }) {
      const content = template.render(values);
      const messageId = await capture({
        idempotencyKey,
        template: template.name,
        to,
        fromName,
        subject: content.subject,
        text: renderEmail(content, "").text,
      });
      return { messageId };
    },
  };
}
