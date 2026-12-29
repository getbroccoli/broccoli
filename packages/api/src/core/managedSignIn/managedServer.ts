import type { BetterAuthPlugin } from "better-auth";
import express from "express";
import { createRemoteJWKSet } from "jose";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import {
  createBetterAuth,
  passwordChangeLogPlugin,
  passwordRateLimit,
  type DeploymentServer,
} from "../auth";
import type { ManagedDeployment } from "../env";
import { createInstanceService, type PasswordResetEmailService } from "../instance";
import type { Readiness } from "../readiness";
import { managedAuth } from "./app";
import { callbackOnlyTrust, managedSignInPlugin } from "./betterAuth";
import { initRouter, waitingGate } from "./http";

const instances = createInstanceService();

export interface ManagedServerOptions {
  deployment: ManagedDeployment;
  orm: Orm;
  transact: Transact;
  /** Signs session cookies. */
  secret: string;
  readiness: Readiness;
  logger: Logger;
  secretBox: SecretBox;
  /** The modules' sign-in endpoints. */
  plugins: BetterAuthPlugin[];
  /** Emails reset links to users with a password or managed sign-in account. */
  passwordResetEmail: Pick<PasswordResetEmailService, "queue">;
}

/**
 * Wires a managed instance: it trusts init tokens and tickets signed by the accounts
 * service, and builds Better Auth from the assignment its init stored. Its router is
 * `POST /api/init`, then the gate that answers 503 to users until init.
 */
export function managedServer({
  deployment: { instanceId, accountsOrigin },
  orm,
  transact,
  secret,
  readiness,
  logger,
  secretBox,
  plugins,
  passwordResetEmail,
}: ManagedServerOptions): DeploymentServer {
  const signer = {
    issuer: accountsOrigin,
    keys: createRemoteJWKSet(new URL("/.well-known/jwks.json", accountsOrigin)),
  };
  const auth = managedAuth(orm, (assignment) =>
    createBetterAuth({
      orm,
      secret,
      logger,
      publicUrl: assignment.publicOrigin,
      // Better Auth asks for a reset without a signed-in user.
      sendResetPassword: (user, token) =>
        passwordResetEmail.queue(PrincipalSecurityContext.system(), user, token),
      plugins: [
        managedSignInPlugin({ transact, assignment, tokenCheck: signer }),
        ...plugins,
        passwordChangeLogPlugin({ logger, mode: "managed" }),
      ],
      trustedOrigins: callbackOnlyTrust(assignment),
    }),
  );
  const tokenCheck = { ...signer, audience: `instance:${instanceId}` };
  const publicOrigin = async () => (await instances.readInstance(orm)).assignment!.publicOrigin;
  return {
    auth,
    router: express
      .Router()
      .use(initRouter({ transact, tokenCheck, readiness, auth, logger, instanceId, secretBox }))
      .use(waitingGate(auth))
      .use(passwordRateLimit("managed")),
    initStatus: async () => ((await auth.current()) ? "ready" : "waiting"),
    // The waiting gate answers until init stored the assignment, so it exists here.
    publicOrigin,
    trustedPublicOrigin: publicOrigin,
  };
}
