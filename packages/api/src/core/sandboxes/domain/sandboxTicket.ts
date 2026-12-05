import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

import { z } from "zod";

/** How long a sign-in link works: long enough to open, short enough that a leaked one is stale. */
export const SANDBOX_TICKET_LIFETIME_MS = 120_000;

/** A ticket is a few hundred characters; anything far longer is refused before any work. */
export const MAX_SANDBOX_TICKET_LENGTH = 2048;

/** A one-time sign-in to a sandbox run as one of its users. */
export interface SandboxTicket {
  sandboxId: string;
  runId: string;
  userId: string;
  jti: string;
  expiresAt: Date;
}

/** Signs a ticket for `subject` with a key derived from the sandbox key; it expires two minutes after `now`. */
export function signSandboxTicket(
  subject: { sandboxId: string; runId: string; userId: string },
  sandboxKey: string,
  now: Date,
): string {
  const payload = {
    v: 1,
    ...subject,
    jti: randomBytes(16).toString("base64url"),
    exp: Math.floor((now.getTime() + SANDBOX_TICKET_LIFETIME_MS) / 1000),
  };
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${payloadPart}.${signature(payloadPart, sandboxKey).toString("base64url")}`;
}

/** The ticket's claims when this sandbox key signed it; null otherwise. Expiry is the caller's check. */
export function readSandboxTicket(ticket: string, sandboxKey: string): SandboxTicket | null {
  if (ticket.length > MAX_SANDBOX_TICKET_LENGTH) {
    return null;
  }
  const [payloadPart, signaturePart, ...rest] = ticket.split(".");
  if (!payloadPart || signaturePart === undefined || rest.length > 0) {
    return null;
  }
  const expected = signature(payloadPart, sandboxKey);
  const given = Buffer.from(signaturePart, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  const claims = ticketClaims.safeParse(parseJson(Buffer.from(payloadPart, "base64url")));
  if (!claims.success) {
    return null;
  }
  const { sandboxId, runId, userId, jti, exp } = claims.data;
  return { sandboxId, runId, userId, jti, expiresAt: new Date(exp * 1000) };
}

const ticketClaims = z.object({
  v: z.literal(1),
  sandboxId: z.string(),
  runId: z.string(),
  userId: z.string(),
  jti: z.string(),
  exp: z.number().int(),
});

/** The sandbox key is also the sandbox's encryption key, so tickets sign with a key derived for them alone. */
function signature(payloadPart: string, sandboxKey: string): Buffer {
  const ticketKey = Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(sandboxKey, "base64url"),
      "",
      "broccoli sandbox sign-in ticket",
      32,
    ),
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
