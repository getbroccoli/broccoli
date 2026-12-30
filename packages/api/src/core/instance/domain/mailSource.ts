import { z } from "zod";
import { type FieldError, invalidInput } from "@getbroccoli/sdk";

/** How an instance sends email: Broccoli's relay, the owner's SMTP server or Resend key, or not at all. */
export const MAIL_SOURCES = [
  "broccoli_mail_relay",
  "smtp_server",
  "resend_api",
  "no_email",
] as const;

export type MailSource = (typeof MAIL_SOURCES)[number];

/** Who runs the instance: only a managed one has Broccoli's relay, only a self-hosted one no email. */
export type MailHosting = "managed" | "self_hosted";

/** The source until the owner chooses one, which the other hosting never offers. */
export const DEFAULT_MAIL_SOURCE = {
  managed: "broccoli_mail_relay",
  self_hosted: "no_email",
} as const satisfies Record<MailHosting, MailSource>;

/** The saved mail choice; the SMTP URL or Resend key itself is read separately. */
export interface MailConfig {
  source: MailSource;
  from: string | null;
  hasSecret: boolean;
}

/** The owner's mail choice as they submit it. */
export interface MailChoice {
  source: MailSource;
  from?: string | null;
  /** The SMTP URL or the Resend key; blank keeps the saved one. */
  secret?: string | null;
}

/** What saving a choice stores: `secret` undefined keeps the saved one, null forgets it. */
export interface MailSettingsChange {
  source: MailSource;
  from: string | null;
  secret: string | null | undefined;
}

/**
 * Checks a choice against the saved one. A secret belongs to its source, so changing the source
 * needs a new one; No email forgets it and keeps the From address for later, Broccoli's relay
 * forgets both.
 */
export function decideMailSettings(
  choice: MailChoice,
  saved: MailConfig,
  hosting: MailHosting,
): MailSettingsChange {
  if (choice.source === "broccoli_mail_relay" || choice.source === "no_email") {
    if (choice.source !== DEFAULT_MAIL_SOURCE[hosting]) {
      throw invalidInput([{ field: "source", code: "not_allowed" }]);
    }
    const from = choice.source === "no_email" ? saved.from : null;
    return { source: choice.source, from, secret: null };
  }
  const from = choice.from?.trim() || null;
  const secret = choice.secret?.trim() || undefined;
  const fieldErrors: FieldError[] = [];
  if (from === null) {
    fieldErrors.push({ field: "from", code: "required" });
  } else if (!z.email().safeParse(from).success) {
    fieldErrors.push({ field: "from", code: "invalid" });
  }
  if (secret === undefined && (saved.source !== choice.source || !saved.hasSecret)) {
    fieldErrors.push({ field: "secret", code: "required" });
  } else if (secret !== undefined && choice.source === "smtp_server") {
    if (!isSmtpUrl(secret)) {
      fieldErrors.push({ field: "secret", code: "invalid" });
    } else if (hosting === "managed" && !isStartTlsUrl(secret)) {
      fieldErrors.push({ field: "secret", code: "port_not_allowed" });
    }
  }
  if (fieldErrors.length > 0) {
    throw invalidInput(fieldErrors);
  }
  return { source: choice.source, from, secret };
}

/**
 * Whether the URL is smtp:// on port 587, where TLS starts after connecting. It is the only mail
 * port a managed instance reaches; any other could probe Broccoli's own network.
 */
function isStartTlsUrl(url: string): boolean {
  const { port, protocol } = new URL(url);
  return protocol === "smtp:" && (port === "" || port === "587");
}

function isSmtpUrl(text: string): boolean {
  try {
    const url = new URL(text);
    // Query options could make the mail library run a local program instead of connecting.
    return (
      (url.protocol === "smtp:" || url.protocol === "smtps:") &&
      url.hostname !== "" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}
