import type { SecurityContext } from "../security";

/** What core adds to every template's values before render. */
export interface NotificationEmailContext {
  recipientEmail: string;
  /** The instance origin, such as https://hr.example.com; "" in a sandbox, whose links stay root-relative. */
  linkOrigin: string;
  companyName: string;
}

/** The blocks a module email may show, in order; core adds the company line, the button and the footer. */
export type NotificationEmailBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "note"; text: string; author: string };

/** What a module's email says; core draws it in Broccoli's layout. */
export interface NotificationEmailContent {
  /** One line; core collapses whitespace and newlines. */
  subject: string;
  blocks: readonly NotificationEmailBlock[];
  /** The button: a path on this instance, such as /items/I-2; null shows none. */
  action: { label: string; path: string; hint: string } | null;
  /** Ends "Sent to <email> because …", such as "you coordinate this item". */
  reason: string;
}

/**
 * An email a module's notify steps may send, under a key starting with the module id. Core reads
 * the record type's visibility for the recipient first; `readValues` runs only when they may read
 * the record, and answers null to send nothing.
 */
export interface NotificationEmailTemplate<Values> {
  /** The module's own record type the template is about; a run on another type sends nothing. */
  recordType: string;
  readValues(
    recipient: SecurityContext,
    recordId: string,
  ): Promise<{ values: Values; senderName: string | null } | null>;
  render(values: Values & NotificationEmailContext): NotificationEmailContent;
}
