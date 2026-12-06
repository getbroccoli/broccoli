import type { BetterAuthPlugin } from "better-auth";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact } from "@broccoli/sdk/db";

import { createBetterAuth, type DeploymentServer, fixedAuth } from "../auth";
import type { SandboxDeployment } from "../env";
import { sandboxSignInPlugin, type SandboxSignInOptions } from "./betterAuth";
import { capturedMailRepository } from "./db";
import { childMailReadout } from "./http";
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
  findSampleUserId: SandboxSignInOptions["findSampleUserId"];
}

/**
 * Wires a sandbox: no setup and no password, only one-time tickets from live, under its run's own
 * cookie names. On its own HTTPS host its origin is fixed and its cookies are `__Host-` and Strict;
 * on the slot port its origin comes from each request. Its captured mail is served only to its
 * runner, under the readout token.
 */
export function sandboxServer({
  deployment: { sandboxId, runId, readoutToken, slot, publicUrl },
  transact,
  sandboxKey,
  plugins,
  clock,
  findSampleUserId,
  ...options
}: SandboxServerOptions): DeploymentServer {
  return {
    auth: fixedAuth(
      createBetterAuth({
        ...options,
        publicUrl,
        passwordSignIn: false,
        cookiePrefix: sandboxCookiePrefix(slot, runId, publicUrl !== undefined),
        strictHostCookies: publicUrl !== undefined,
        plugins: [
          sandboxSignInPlugin({
            transact,
            run: { sandboxId, runId },
            sandboxKey,
            clock,
            findSampleUserId,
          }),
          ...plugins,
        ],
      }),
    ),
    router: childMailReadout({
      token: readoutToken,
      listMail: (query) => capturedMailRepository(transact).listForRun(runId, query),
    }),
    publicOrigin: (request) =>
      Promise.resolve(
        publicUrl ? new URL(publicUrl).origin : `${request.protocol}://${request.host}`,
      ),
  };
}
