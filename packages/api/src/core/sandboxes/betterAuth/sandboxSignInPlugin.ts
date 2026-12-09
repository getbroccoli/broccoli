import type { GenericEndpointContext } from "@better-auth/core";
import { createAuthEndpoint } from "@better-auth/core/api";
import { runWithAdapter } from "@better-auth/core/context";
import type { BetterAuthPlugin } from "better-auth";
import { setSessionCookie } from "better-auth/cookies";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { ormOf, type Transact, type Tx } from "@getbroccoli/sdk/db";

import { authDatabase, browserSessionRepository, managedTicketRepository } from "../../auth";
import {
  REVIEW_DEADLINE_MS,
  readSandboxTicket,
  reviewSignInBody,
  type SandboxTicket,
} from "../domain";

/** One answer for every refused ticket, so a caller learns nothing about why. */
const REFUSAL = "This sign-in link has expired or was already used.";

export interface SandboxSignInOptions {
  transact: Transact;
  /** The run this sandbox server is; a ticket for another sandbox or run is refused. */
  run: { sandboxId: string; runId: string };
  /** The sandbox key, which signs its tickets. */
  sandboxKey: string;
  clock: () => Date;
  findSampleUserId?: (tx: Tx, name: string) => Promise<string | null>;
}

/** A ticket that may not sign in here: wrong run, missing user, used before or expired. */
class TicketRefusedError extends Error {}

/**
 * `POST /api/auth/sandbox/sign-in` takes a one-time ticket that live signed and signs its user in:
 * a 303 to `/` with the session cookie, or 401 with one refusal whatever the reason.
 */
export function sandboxSignInPlugin(options: SandboxSignInOptions) {
  return {
    id: "sandbox-sign-in",
    endpoints: {
      sandboxSignIn: createAuthEndpoint(
        "/sandbox/sign-in",
        { method: "POST", body: z.object({ ticket: z.unknown().optional() }) },
        (ctx) => exchangeTicket(ctx, ctx.body.ticket, options),
      ),
      sandboxReviewSignIn: createAuthEndpoint.serverOnly(
        { method: "POST", body: reviewSignInBody },
        (ctx) => exchangeTicket(ctx, ctx.body.ticket, options, ctx.body.kind),
      ),
    },
  } satisfies BetterAuthPlugin;
}

async function exchangeTicket(
  ctx: GenericEndpointContext,
  raw: unknown,
  options: SandboxSignInOptions,
  kind?: "OPEN" | "SWITCH",
) {
  try {
    const ticket = typeof raw === "string" ? readSandboxTicket(raw, options.sandboxKey) : null;
    if (!ticket || (kind && ticket.personName !== undefined)) return refused();
    const priorToken = kind
      ? await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret)
      : null;
    if (kind === "SWITCH" && !priorToken) return refused();
    const result = await signIn(ctx, ticket, options, priorToken || null, kind);
    await setSessionCookie(ctx, result);
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (!kind) headers.set("location", "/");
    return new Response(null, { status: kind ? 204 : 303, headers });
  } catch (error) {
    if (!(error instanceof TicketRefusedError)) {
      ctx.context.logger.error("Sandbox sign-in failed", {
        runId: options.run.runId,
        sandboxId: options.run.sandboxId,
        error: (error as Error).name,
      });
      if (kind)
        return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return refused();
  }
}

/** Uses the ticket and creates the session in one transaction, checking expiry last with a fresh clock. */
function signIn(
  ctx: GenericEndpointContext,
  ticket: SandboxTicket,
  { transact, run, clock, findSampleUserId }: SandboxSignInOptions,
  priorToken: string | null,
  kind?: "OPEN" | "SWITCH",
) {
  if (ticket.sandboxId !== run.sandboxId || ticket.runId !== run.runId) {
    throw new TicketRefusedError();
  }
  if (kind && ticket.expiresAt <= clock()) throw new TicketRefusedError();
  const { internalAdapter, options } = ctx.context;
  return transact((tx) =>
    runWithAdapter(authDatabase(ormOf(tx))(options), async () => {
      if (kind) await limitReviewTransaction(tx, ticket.expiresAt, clock());
      const userId =
        ticket.personName === undefined
          ? ticket.userId
          : await findSampleUserId?.(tx, ticket.personName);
      const user = userId ? await internalAdapter.findUserById(userId) : null;
      const tickets = managedTicketRepository(tx);
      if (!user) throw new TicketRefusedError();
      if (priorToken) {
        const prior = await browserSessionRepository(tx).retire(priorToken);
        if (
          kind === "SWITCH" &&
          (!prior || prior.expiresAt <= clock() || prior.userId === user.id)
        ) {
          throw new TicketRefusedError();
        }
      }
      if (!(await tickets.consume(ticket.jti, ticket.expiresAt))) throw new TicketRefusedError();
      await tickets.deleteExpired(clock());
      if (ticket.expiresAt <= clock()) {
        throw new TicketRefusedError();
      }
      const session = await internalAdapter.createSession(user.id);
      if (kind && ticket.expiresAt <= clock()) throw new TicketRefusedError();
      return { session, user };
    }),
  );
}

async function limitReviewTransaction(tx: Tx, expiresAt: Date, now: Date) {
  const remaining = Math.min(+expiresAt - +now, REVIEW_DEADLINE_MS);
  if (remaining <= 0) throw new TicketRefusedError();
  const milliseconds = String(remaining);
  await ormOf(tx).execute(sql`select
    set_config('statement_timeout', ${milliseconds}, true),
    set_config('transaction_timeout', ${milliseconds}, true)`);
}

function refused(): Response {
  return Response.json(
    { message: REFUSAL },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}
