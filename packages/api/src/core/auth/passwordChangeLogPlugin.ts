import type { Logger } from "@getbroccoli/sdk";
import { createAuthMiddleware } from "@better-auth/core/api";
import { APIError } from "@better-auth/core/error";
import type { BetterAuthPlugin } from "better-auth";

export type PasswordChangeLogMode = "self_hosted" | "managed";

/** Logs one identifier-only line after a password change succeeds. */
export function passwordChangeLogPlugin({
  logger,
  mode,
}: {
  logger: Logger;
  mode: PasswordChangeLogMode;
}): BetterAuthPlugin {
  return {
    id: "password-change-log",
    hooks: {
      after: [
        {
          matcher: (ctx) => ctx.path === "/change-password",
          handler: createAuthMiddleware((ctx) => {
            if (ctx.context.returned instanceof APIError) return Promise.resolve();
            const userId = ctx.context.session?.user.id;
            if (userId) {
              logger.info({ userId, mode }, "Password changed");
            }
            return Promise.resolve();
          }),
        },
      ],
    },
  };
}
