import { z } from "zod";
import { createUploadTicketSigner } from "../../../core/files/tickets";

/** A one-time permission for one agent connection to upload one module package. */
export interface UploadTicket {
  userId: string;
  connectionId: string;
  clientId: string;
  jti: string;
  expiresAt: Date;
}

const signer = createUploadTicketSigner(
  "broccoli module package upload",
  z.object({
    userId: z.string(),
    connectionId: z.string(),
    clientId: z.string(),
  }),
);

/** Signs a ticket for `subject` with a key derived from live's encryption key; it expires ten minutes after `now`. */
export function signUploadTicket(
  subject: { userId: string; connectionId: string; clientId: string },
  key: string,
  now: Date,
): { ticket: string; expiresAt: Date } {
  return signer.signUploadTicket(subject, key, now);
}

/** The ticket's claims when `key` signed it and it has not expired at `now`; null otherwise. */
export function readUploadTicket(ticket: string, key: string, now: Date): UploadTicket | null {
  return signer.readUploadTicket(ticket, key, now);
}
