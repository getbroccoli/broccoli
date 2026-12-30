import { domainToASCII } from "node:url";

import { createTransport } from "nodemailer";

import { MailRefusedError } from "./mailRefusedError";
import type { OutgoingMail } from "./mailer";

/** An SMTP server; `requiresTls` refuses one that would take the password or email unencrypted. */
export interface SmtpServer {
  url: string;
  requiresTls: boolean;
}

/** Connects and signs in to `server` without sending anything. */
export async function verifySmtpServer(server: SmtpServer): Promise<void> {
  const transport = smtpTransport(server);
  try {
    if (!(await transport.verify())) {
      throw new MailRefusedError("The SMTP server could not be checked", false);
    }
  } catch (error) {
    throw smtpRefusal(error);
  } finally {
    transport.close();
  }
}

/** Sends through `server`, one connection per email. */
export function createSmtpMailer(server: SmtpServer) {
  return async (mail: OutgoingMail): Promise<{ messageId: string | null }> => {
    const transport = smtpTransport(server);
    try {
      const info = await transport.sendMail({
        from: { name: mail.fromName, address: mail.from },
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
      return { messageId: info.messageId || null };
    } catch (error) {
      throw smtpRefusal(error);
    } finally {
      transport.close();
    }
  };
}

const CONNECTION_TIMEOUT_MS = 15_000;
const GREETING_TIMEOUT_MS = 10_000;
const SOCKET_TIMEOUT_MS = 30_000;

/** Failures a later try may get past: the network, timeouts, and the server's 4xx replies. */
const RETRYABLE_CODES = new Set(["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ETLS"]);

function smtpTransport({ url, requiresTls }: SmtpServer) {
  // Only the connection is taken from the URL: nodemailer would read other options from its
  // query, such as one that runs a local program instead.
  const { protocol, hostname, port, username, password } = new URL(url);
  return createTransport({
    host: hostOf(hostname),
    port: port === "" ? undefined : Number(port),
    secure: protocol === "smtps:",
    requireTLS: requiresTls,
    auth: username
      ? { user: decodeLeniently(username), pass: decodeLeniently(password) }
      : undefined,
    connectionTimeout: CONNECTION_TIMEOUT_MS,
    greetingTimeout: GREETING_TIMEOUT_MS,
    socketTimeout: SOCKET_TIMEOUT_MS,
  });
}

/** An SMTP URL's host as the network expects it: IPv6 without brackets, names in their DNS form. */
function hostOf(hostname: string): string {
  if (hostname.startsWith("[")) {
    return hostname.slice(1, -1);
  }
  // An smtp: URL keeps a name's non-ASCII letters percent-encoded.
  return domainToASCII(decodeLeniently(hostname)) || hostname;
}

/** Percent-decoded text; a stray `%`, such as in a password, stays as typed. */
function decodeLeniently(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function smtpRefusal(error: unknown): MailRefusedError {
  const { code, responseCode, response, message } = error as {
    code?: string;
    responseCode?: number;
    response?: string;
    message?: string;
  };
  const retryable =
    RETRYABLE_CODES.has(code ?? "") ||
    (responseCode !== undefined && responseCode >= 400 && responseCode < 500);
  return new MailRefusedError(
    `The SMTP server refused (${code ?? "unknown"}${responseCode ? ` ${responseCode}` : ""})`,
    retryable,
    response ?? message ?? null,
  );
}
