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
  SANDBOX_PERSON_REFUSED_STATUS,
  type SamplePerson,
  type SandboxPersonRefusal,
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
  findSampleUserId?: (tx: Tx, name: string) => Promise<SamplePerson>;
}

/** A ticket that may not sign in here: wrong run, missing user, used before or expired. */
class TicketRefusedError extends Error {}

/** A valid ticket its sample name reached nobody for: nobody has it, or more than one person does. */
class SamplePersonRefusedError extends Error {
  constructor(
    readonly reason: SandboxPersonRefusal,
    readonly personName: string,
  ) {
    super(reason);
  }
}

/**
 * `POST /api/auth/sandbox/sign-in` takes a one-time ticket that live signed and signs its user in:
 * a 303 to `/` with the session cookie, 401 with one refusal for a ticket that may not sign in,
 * or 422 with the name in its message for a valid ticket that names nobody in this run.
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
): Promise<Response> {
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
    if (error instanceof SamplePersonRefusedError) {
      ctx.context.logger.warn("Sandbox sign-in refused", {
        runId: options.run.runId,
        sandboxId: options.run.sandboxId,
        outcome: "name_refused",
        reason: error.reason,
      });
      return nameRefused(error.reason, error.personName);
    }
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
async function signIn(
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
  const outcome = await transact((tx) =>
    runWithAdapter(authDatabase(ormOf(tx))(options), async () => {
      if (kind) await limitReviewTransaction(tx, ticket.expiresAt, clock());
      // The ticket is used before its name is read, so a stale or replayed one gets the one
      // refusal whatever name it carries, and a name refusal still keeps it used.
      const tickets = managedTicketRepository(tx);
      if (!(await tickets.consume(ticket.jti, ticket.expiresAt))) throw new TicketRefusedError();
      await tickets.deleteExpired(clock());
      if (ticket.expiresAt <= clock()) throw new TicketRefusedError();
      const found = await userOf(ctx, tx, ticket, findSampleUserId);
      if ("reason" in found)
        return { refused: { reason: found.reason, personName: ticket.personName! } };
      const { user } = found;
      if (priorToken) {
        const prior = await browserSessionRepository(tx).retire(priorToken);
        if (
          kind === "SWITCH" &&
          (!prior || prior.expiresAt <= clock() || prior.userId === user.id)
        ) {
          throw new TicketRefusedError();
        }
      }
      const session = await internalAdapter.createSession(user.id);
      if (kind && ticket.expiresAt <= clock()) throw new TicketRefusedError();
      return { session, user };
    }),
  );
  if (outcome.refused) {
    throw new SamplePersonRefusedError(outcome.refused.reason, outcome.refused.personName);
  }
  return outcome;
}

/** The user a ticket is for: its own, or the one sample person named, or why the name reached none. */
async function userOf(
  ctx: GenericEndpointContext,
  tx: Tx,
  ticket: SandboxTicket,
  findSampleUserId: SandboxSignInOptions["findSampleUserId"],
) {
  const { internalAdapter } = ctx.context;
  if (ticket.personName !== undefined) {
    const sample = (await findSampleUserId?.(tx, ticket.personName)) ?? {
      reason: "UNKNOWN_PERSON",
    };
    if ("reason" in sample) return sample;
    // The name resolved, so its account may have been withdrawn since; that is no name refusal.
    const user = await internalAdapter.findUserById(sample.id);
    if (!user) throw new TicketRefusedError();
    return { user };
  }
  const user = await internalAdapter.findUserById(ticket.userId);
  if (!user) throw new TicketRefusedError();
  return { user };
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

/**
 * The answer for a valid ticket naming nobody: the reason and the name the caller asked for, which
 * leaks nothing and lets its page say which name reached nobody without listing people.
 */
function nameRefused(reason: SandboxPersonRefusal, personName: string): Response {
  return Response.json(
    { reason, personName },
    { status: SANDBOX_PERSON_REFUSED_STATUS, headers: { "Cache-Control": "no-store" } },
  );
}
