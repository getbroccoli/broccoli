import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Signs and reads one-time upload tickets whose claims have the caller's `subject` shape. */
export interface UploadTicketSigner<T extends object> {
  /** Signs a ticket for `subject`; it expires ten minutes after `now`. */
  signUploadTicket(subject: T, key: string, now: Date): { ticket: string; expiresAt: Date };
  /** The claims when `key` signed this unexpired ticket; null otherwise. */
  readUploadTicket(ticket: string, key: string, now: Date): (T & UploadTicketClaims) | null;
}

/** What every upload ticket adds to its subject: it is used once, by this instant. */
export interface UploadTicketClaims {
  jti: string;
  expiresAt: Date;
}

/**
 * A signer for one purpose of upload tickets. `info` names that purpose, and its own derived key
 * keeps a ticket from opening another purpose's route; `subjectSchema` describes the caller's claims.
 */
export function createUploadTicketSigner<T extends object>(
  info: string,
  subjectSchema: z.ZodType<T>,
): UploadTicketSigner<T> {
  return {
    signUploadTicket: (subject, key, now) => signUploadTicket(info, subject, key, now),
    readUploadTicket: (ticket, key, now) => readUploadTicket(info, subjectSchema, ticket, key, now),
  };
}

/** Long enough to build and upload a file, short enough that a leaked link is stale. */
const UPLOAD_TICKET_LIFETIME_MS = 600_000;

/** Holds a spreadsheet's whole column mapping, and still fits the 8 KB header of common proxies. */
const MAX_UPLOAD_TICKET_LENGTH = 6000;

const TICKET_ENVELOPE = z.object({
  v: z.literal(1),
  jti: z.string(),
  exp: z.number().int(),
});

function signUploadTicket<T extends object>(
  info: string,
  subject: T,
  key: string,
  now: Date,
): { ticket: string; expiresAt: Date } {
  const exp = Math.floor((now.getTime() + UPLOAD_TICKET_LIFETIME_MS) / 1000);
  const payload = { ...subject, v: 1, jti: randomBytes(16).toString("base64url"), exp };
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    ticket: `${payloadPart}.${signature(info, payloadPart, key).toString("base64url")}`,
    expiresAt: new Date(exp * 1000),
  };
}

function readUploadTicket<T extends object>(
  info: string,
  subjectSchema: z.ZodType<T>,
  ticket: string,
  key: string,
  now: Date,
): (T & UploadTicketClaims) | null {
  if (ticket.length > MAX_UPLOAD_TICKET_LENGTH) {
    return null;
  }
  const [payloadPart, signaturePart, ...rest] = ticket.split(".");
  if (!payloadPart || signaturePart === undefined || rest.length > 0) {
    return null;
  }
  const expected = signature(info, payloadPart, key);
  const given = Buffer.from(signaturePart, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  const claims = readTicketClaims(payloadPart);
  if (!claims || claims.exp * 1000 <= now.getTime()) {
    return null;
  }
  const subject = subjectSchema.safeParse(claims.subject);
  if (!subject.success) {
    return null;
  }
  return { ...subject.data, jti: claims.jti, expiresAt: new Date(claims.exp * 1000) };
}

interface TicketClaims extends z.infer<typeof TICKET_ENVELOPE> {
  subject: unknown;
}

/** The envelope and the rest as the caller's subject; null for bytes that are not claims. */
function readTicketClaims(payloadPart: string): TicketClaims | null {
  try {
    const payload: unknown = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    const { v, jti, exp, ...subject } = payload as Record<string, unknown>;
    const envelope = TICKET_ENVELOPE.safeParse({ v, jti, exp });
    return envelope.success ? { ...envelope.data, subject } : null;
  } catch {
    return null;
  }
}

/** Each purpose signs with its own derived key, so one purpose's ticket never opens another's route. */
function signature(info: string, payloadPart: string, key: string): Buffer {
  const ticketKey = Buffer.from(hkdfSync("sha256", Buffer.from(key, "base64url"), "", info, 32));
  return createHmac("sha256", ticketKey).update(payloadPart).digest();
}
