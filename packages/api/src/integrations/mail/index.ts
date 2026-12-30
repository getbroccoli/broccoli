// Public values.
export { createCaptureMailer } from "./captureMailer";
export { createMailer } from "./mailer";
export { MailRefusedError } from "./mailRefusedError";
export { paragraphBlocks } from "./paragraphBlocks";
export { createRelayMailer } from "./relayMailer";
export { renderEmail } from "./renderEmail";
export { senderName } from "./senderName";
export { verifySmtpServer } from "./smtpMailer";

// Public types.
export type { CapturedMailInput, MailCapture } from "./captureMailer";
export type { EmailTemplate, Mailer, MailMessage, MailTransport } from "./mailer";
export type { EmailBlock, EmailContent } from "./renderEmail";
export type { SmtpServer } from "./smtpMailer";
