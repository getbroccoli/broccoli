import { z } from "zod";
import type { RecordType } from "@getbroccoli/sdk/records";

import { createUploadTicketSigner, type UploadTicketClaims } from "../../files";

/** What an upload link binds: one agent connection, one record and the file name it may add. */
export interface AttachmentTicketSubject {
  userId: string;
  connectionId: string;
  clientId: string;
  recordType: RecordType;
  recordId: string;
  fileName: string;
}

/** An upload link's claims, read once it is signed and unexpired. */
export type AttachmentTicket = AttachmentTicketSubject & UploadTicketClaims;

const signer = createUploadTicketSigner(
  "broccoli record attachment upload",
  z.object({
    userId: z.string(),
    connectionId: z.string(),
    clientId: z.string(),
    // The stored type, as the registry names it; the value came from a registration.
    recordType: z.custom<RecordType>((value) => typeof value === "string"),
    recordId: z.string(),
    fileName: z.string(),
  }),
);

/** Signs a ticket for `subject` with a key derived from live's encryption key; it expires ten minutes after `now`. */
export function signAttachmentTicket(
  subject: AttachmentTicketSubject,
  key: string,
  now: Date,
): { ticket: string; expiresAt: Date } {
  return signer.signUploadTicket(subject, key, now);
}

/** The ticket's claims when `key` signed it and it has not expired at `now`; null otherwise. */
export function readAttachmentTicket(
  ticket: string,
  key: string,
  now: Date,
): AttachmentTicket | null {
  return signer.readUploadTicket(ticket, key, now);
}
