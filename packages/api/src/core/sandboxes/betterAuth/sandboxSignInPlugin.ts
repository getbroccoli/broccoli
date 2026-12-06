import type { GenericEndpointContext } from "@better-auth/core";
import { createAuthEndpoint } from "@better-auth/core/api";
import { runWithAdapter } from "@better-auth/core/context";
import type { BetterAuthPlugin } from "better-auth";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { ormOf, type Transact, type Tx } from "@broccoli/sdk/db";

import { authDatabase, managedTicketRepository } from "../../auth";
import { readSandboxTicket, type SandboxTicket } from "../domain";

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
        async (ctx) => {
          try {
            const ticket =
              typeof ctx.body.ticket === "string"
                ? readSandboxTicket(ctx.body.ticket, options.sandboxKey)
                : null;
            if (!ticket) {
              return refused();
            }
            await setSessionCookie(ctx, await signIn(ctx, ticket, options));
            return new Response(null, {
              status: 303,
              headers: { location: "/", "Cache-Control": "no-store" },
            });
          } catch (error) {
            if (!(error instanceof TicketRefusedError)) {
              // Never log the ticket, the cookie or the request body.
              ctx.context.logger.error("Sandbox sign-in failed", { error: (error as Error).name });
            }
            return refused();
          }
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

/** Uses the ticket and creates the session in one transaction, checking expiry last with a fresh clock. */
function signIn(
  ctx: GenericEndpointContext,
  ticket: SandboxTicket,
  { transact, run, clock, findSampleUserId }: SandboxSignInOptions,
) {
  if (ticket.sandboxId !== run.sandboxId || ticket.runId !== run.runId) {
    throw new TicketRefusedError();
  }
  const { internalAdapter, options } = ctx.context;
  return transact((tx) =>
    runWithAdapter(authDatabase(ormOf(tx))(options), async () => {
      const userId =
        ticket.personName === undefined
          ? ticket.userId
          : await findSampleUserId?.(tx, ticket.personName);
      const user = userId ? await internalAdapter.findUserById(userId) : null;
      const tickets = managedTicketRepository(tx);
      if (!user || !(await tickets.consume(ticket.jti, ticket.expiresAt))) {
        throw new TicketRefusedError();
      }
      await tickets.deleteExpired(clock());
      if (ticket.expiresAt <= clock()) {
        throw new TicketRefusedError();
      }
      return { session: await internalAdapter.createSession(user.id), user };
    }),
  );
}

function refused(): Response {
  return Response.json(
    { message: REFUSAL },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}
