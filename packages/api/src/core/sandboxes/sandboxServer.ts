import type { BetterAuthPlugin } from "better-auth";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { createBetterAuth, type DeploymentServer, fixedAuth } from "../auth";
import type { SandboxDeployment } from "../env";
import { sandboxSignInPlugin, type SandboxSignInOptions } from "./betterAuth";
import { capturedMailRepository } from "./db";
import { childReadout } from "./http";
import {
  type ReviewAppMenuPage,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
  sandboxCookiePrefix,
} from "./domain";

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
  sandboxPeople?: (query: ReviewPeopleQuery) => Promise<ReviewPeoplePage>;
  sandboxAppMenu?: () => ReviewAppMenuPage;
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
  sandboxPeople,
  sandboxAppMenu,
  ...options
}: SandboxServerOptions): DeploymentServer {
  const auth = createBetterAuth({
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
  });
  return {
    auth: fixedAuth(auth),
    router: childReadout({
      token: readoutToken,
      runId,
      logger: options.logger,
      listMail: (query) => capturedMailRepository(transact).listForRun(runId, query),
      listPeople: sandboxPeople,
      appMenu: sandboxAppMenu,
      currentUser: async (cookie) => {
        const signedIn = await auth.api.getSession({
          headers: new Headers({ cookie }),
          query: { disableCookieCache: true, disableRefresh: true },
        });
        return signedIn?.user.id ?? null;
      },
      reviewSignIn: (body, headers) =>
        auth.api.sandboxReviewSignIn({ body, headers, asResponse: true }),
    }),
    publicOrigin: (request) =>
      Promise.resolve(
        publicUrl ? new URL(publicUrl).origin : `${request.protocol}://${request.host}`,
      ),
  };
}
