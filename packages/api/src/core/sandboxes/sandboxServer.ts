import type { BetterAuthPlugin } from "better-auth";
import express from "express";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact } from "@broccoli/sdk/db";

import { createBetterAuth, type DeploymentServer, fixedAuth } from "../auth";
import type { SandboxDeployment } from "../env";
import { sandboxSignInPlugin } from "./betterAuth";
import { sandboxCookiePrefix } from "./domain";

export interface SandboxServerOptions {
  deployment: SandboxDeployment;
  orm: Orm;
  transact: Transact;
  /** Signs session cookies. */
  secret: string;
  /** The sandbox key from the run folder, which signs its sign-in tickets. */
  sandboxKey: string;
  logger: Logger;
  /** The modules' sign-in endpoints. */
  plugins: BetterAuthPlugin[];
  clock: () => Date;
}

/**
 * Wires a sandbox: no setup and no password, only one-time tickets from live, under its slot's cookie
 * names. Its origin is the one live fixes for the slot, else it comes from each request.
 */
export function sandboxServer({
  deployment: { sandboxId, runId, slot, publicUrl },
  transact,
  sandboxKey,
  plugins,
  clock,
  ...options
}: SandboxServerOptions): DeploymentServer {
  return {
    auth: fixedAuth(
      createBetterAuth({
        ...options,
        publicUrl,
        passwordSignIn: false,
        cookiePrefix: sandboxCookiePrefix(slot),
        plugins: [
          sandboxSignInPlugin({ transact, run: { sandboxId, runId }, sandboxKey, clock }),
          ...plugins,
        ],
      }),
    ),
    router: express.Router(),
    publicOrigin: (request) =>
      Promise.resolve(publicUrl ?? `${request.protocol}://${request.host}`),
  };
}
