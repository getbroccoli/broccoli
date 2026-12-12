import type { BetterAuthPlugin } from "better-auth";
import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { passwordRateLimit, type DeploymentServer } from "../auth";
import type { AddApprovedPeople, PasswordResetEmailService, SetupDemo } from "./app";
import { selfHostedAuth } from "./betterAuth";
import { setupRouter } from "./http";

export interface SelfHostedServerOptions {
  orm: Orm;
  transact: Transact;
  /** Signs session cookies. */
  secret: string;
  logger: Logger;
  /** `SELF_HOSTED_PUBLIC_URL`; unset takes the address from each request. */
  publicUrl?: string;
  demo: SetupDemo;
  addApprovedPeople: AddApprovedPeople;
  passwordResetEmail: Pick<PasswordResetEmailService, "queue">;
  /** The modules' sign-in endpoints. */
  plugins: BetterAuthPlugin[];
}

/**
 * Wires a self-hosted instance: password sign-in and reset, and setup for the first visitor,
 * whose endpoints its router limits and origin-checks.
 */
export function selfHostedServer({
  publicUrl,
  ...options
}: SelfHostedServerOptions): DeploymentServer {
  const publicOrigin = publicUrl && new URL(publicUrl).origin;
  const configuredOrigin = publicOrigin ? () => Promise.resolve(publicOrigin) : undefined;
  return {
    auth: selfHostedAuth({ ...options, publicUrl }),
    router: express.Router().use(passwordRateLimit("self_hosted")).use(setupRouter(publicUrl)),
    publicOrigin: (request) =>
      Promise.resolve(publicOrigin || `${request.protocol}://${request.host}`),
    trustedPublicOrigin: configuredOrigin,
  };
}
