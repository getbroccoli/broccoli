import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

import { z } from "zod";

/** How long a sign-in link works: long enough to open, short enough that a leaked one is stale. */
export const SANDBOX_TICKET_LIFETIME_MS = 120_000;

/** A ticket is a few hundred characters; anything far longer is refused before any work. */
export const MAX_SANDBOX_TICKET_LENGTH = 2048;

/** A one-time sign-in to a sandbox run as one of its users. */
export type SandboxTicket = TicketSubject & {
  jti: string;
  expiresAt: Date;
};

type TicketSubject = {
  sandboxId: string;
  runId: string;
} & ({ userId: string; personName?: never } | { userId?: never; personName: string });

/** The exact display name of a sample sandbox account. */
export const sandboxPersonName = z.string().trim().min(1).max(200);

/** Signs a ticket for `subject` with a key derived from the sandbox key and a two-minute maximum lifetime. */
export function signSandboxTicket(
  subject: TicketSubject,
  sandboxKey: string,
  now: Date,
  expiresAt?: Date,
): string {
  const { sandboxId, runId, userId, personName } = subject;
  const payload = {
    v: 1,
    sandboxId,
    runId,
    ...(personName === undefined ? { userId } : { personName }),
    jti: randomBytes(16).toString("base64url"),
    exp: Math.floor(
      Math.min(+now + SANDBOX_TICKET_LIFETIME_MS, expiresAt ? +expiresAt : Infinity) / 1000,
    ),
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
  const { sandboxId, runId, jti, exp } = claims.data;
  const selector =
    claims.data.userId !== undefined
      ? { userId: claims.data.userId }
      : { personName: claims.data.personName };
  return { sandboxId, runId, jti, ...selector, expiresAt: new Date(exp * 1000) };
}

const baseClaims = z.object({
  v: z.literal(1),
  sandboxId: z.string(),
  runId: z.string(),
  jti: z.string(),
  exp: z.number().int(),
});
const ticketClaims = z.union([
  baseClaims.extend({ userId: z.string(), personName: z.never().optional() }),
  baseClaims.extend({ userId: z.never().optional(), personName: sandboxPersonName }),
]);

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
