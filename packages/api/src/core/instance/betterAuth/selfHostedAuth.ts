import type { BetterAuthPlugin } from "better-auth";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { createBetterAuth, fixedAuth, passwordChangeLogPlugin, type AuthSource } from "../../auth";
import type { AddApprovedPeople, PasswordResetEmailService, SetupDemo } from "../app";
import { demoPlugin } from "./demoPlugin";
import { setupPlugin } from "./setupPlugin";

export interface SelfHostedAuthOptions {
  orm: Orm;
  transact: Transact;
  /** Signs session cookies. */
  secret: string;
  /** Unset takes the address from each request. */
  publicUrl?: string;
  logger: Logger;
  demo: SetupDemo;
  addApprovedPeople: AddApprovedPeople;
  passwordResetEmail: Pick<PasswordResetEmailService, "queue">;
  /** The modules' sign-in endpoints. */
  plugins: BetterAuthPlugin[];
}

/** Better Auth of a self-hosted instance: password sign-in, and setup for the first visitor. */
export function selfHostedAuth({
  transact,
  demo,
  addApprovedPeople,
  passwordResetEmail,
  plugins,
  ...options
}: SelfHostedAuthOptions): AuthSource {
  return fixedAuth(
    createBetterAuth({
      ...options,
      // Better Auth asks for a reset without a signed-in user.
      sendResetPassword: (user, token) =>
        passwordResetEmail.queue(PrincipalSecurityContext.system(), user, token),
      plugins: [
        setupPlugin(options.orm, transact, {
          prepareDemoStart: demo.prepareStart,
          addApprovedPeople,
          publicUrl: options.publicUrl,
        }),
        demoPlugin(options.orm, transact, demo.deleteAllEmployees),
        ...plugins,
        passwordChangeLogPlugin({ logger: options.logger, mode: "self_hosted" }),
      ],
    }),
  );
}
