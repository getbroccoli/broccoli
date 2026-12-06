import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Long enough to build and upload a package, short enough that a leaked link is stale. */
export const UPLOAD_TICKET_LIFETIME_MS = 600_000;

/** A ticket is a few hundred characters; anything far longer is refused before any work. */
export const MAX_UPLOAD_TICKET_LENGTH = 2048;

/** A one-time permission for one agent connection to upload one module package. */
export interface UploadTicket {
  userId: string;
  connectionId: string;
  clientId: string;
  jti: string;
  expiresAt: Date;
}

/** Signs a ticket for `subject` with a key derived from live's encryption key; it expires ten minutes after `now`. */
export function signUploadTicket(
  subject: { userId: string; connectionId: string; clientId: string },
  key: string,
  now: Date,
): { ticket: string; expiresAt: Date } {
  const exp = Math.floor((now.getTime() + UPLOAD_TICKET_LIFETIME_MS) / 1000);
  const payload = { v: 1, ...subject, jti: randomBytes(16).toString("base64url"), exp };
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    ticket: `${payloadPart}.${signature(payloadPart, key).toString("base64url")}`,
    expiresAt: new Date(exp * 1000),
  };
}

/** The ticket's claims when `key` signed it and it has not expired at `now`; null otherwise. */
export function readUploadTicket(ticket: string, key: string, now: Date): UploadTicket | null {
  if (ticket.length > MAX_UPLOAD_TICKET_LENGTH) {
    return null;
  }
  const [payloadPart, signaturePart, ...rest] = ticket.split(".");
  if (!payloadPart || signaturePart === undefined || rest.length > 0) {
    return null;
  }
  const expected = signature(payloadPart, key);
  const given = Buffer.from(signaturePart, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  const claims = ticketClaims.safeParse(parseJson(Buffer.from(payloadPart, "base64url")));
  if (!claims.success || claims.data.exp * 1000 <= now.getTime()) {
    return null;
  }
  const { userId, connectionId, clientId, jti, exp } = claims.data;
  return { userId, connectionId, clientId, jti, expiresAt: new Date(exp * 1000) };
}

const ticketClaims = z.object({
  v: z.literal(1),
  userId: z.string(),
  connectionId: z.string(),
  clientId: z.string(),
  jti: z.string(),
  exp: z.number().int(),
});

/** Live's encryption key encrypts secrets too, so tickets sign with a key derived for them alone. */
function signature(payloadPart: string, key: string): Buffer {
  const ticketKey = Buffer.from(
    hkdfSync("sha256", Buffer.from(key, "base64url"), "", "broccoli module package upload", 32),
  );
  return createHmac("sha256", ticketKey).update(payloadPart).digest();
}

function parseJson(bytes: Buffer): unknown {
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    return null;
  }
}
