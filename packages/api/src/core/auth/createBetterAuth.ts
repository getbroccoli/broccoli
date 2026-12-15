import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth, type BetterAuthOptions, type BetterAuthPlugin } from "better-auth";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, OrmTransaction } from "@getbroccoli/sdk/db";

import * as schema from "./schema";

export const PASSWORD_LENGTH = { min: 8, max: 128 } as const;

/** The auth endpoints that take a password, which answer 404 when password sign-in is off. */
const PASSWORD_PATHS = [
  "/sign-in/email",
  "/sign-up/email",
  "/request-password-reset",
  "/reset-password",
  "/change-password",
  "/verify-password",
  // The invite plugin's acceptance sets a password and signs in.
  "/invite/accept",
];

/** How long a password reset link works. */
const RESET_PASSWORD_SECONDS = 60 * 60;

export interface AuthConfig<Plugins extends BetterAuthPlugin[] = BetterAuthPlugin[]> {
  orm: Orm;
  /** Signs session cookies. */
  secret: string;
  /** Unset takes the address from each request. */
  publicUrl?: string;
  plugins: Plugins;
  /** Origins Better Auth trusts besides its own; may depend on the request. */
  trustedOrigins?: BetterAuthOptions["trustedOrigins"];
  /** Emails a password reset token; without it nobody can reset a password. */
  sendResetPassword?: (user: { id: string }, token: string) => Promise<void>;
  /** False turns off email and password sign-in, for a sandbox, whose only sign-in is its plugin. */
  passwordSignIn?: boolean;
  /** Prefixes the cookie names, so a sandbox on live's host never shares live's session cookie. */
  cookiePrefix?: string;
  /**
   * For a sandbox on its own HTTPS host: `cookiePrefix` already starts with `__Host-`, and the
   * cookies are Secure and SameSite=Strict, so no other site's request carries them.
   */
  strictHostCookies?: boolean;
  logger: Logger;
}

// Better Auth infers its API from the options, which no hand-written interface can state.
// eslint-disable-next-line no-restricted-syntax
export type Auth = ReturnType<typeof createBetterAuth>;

/** Better Auth with email and password sign-in; nobody can sign up. */
export function createBetterAuth<Plugins extends BetterAuthPlugin[]>({
  orm,
  secret,
  publicUrl,
  plugins,
  trustedOrigins,
  sendResetPassword,
  passwordSignIn = true,
  cookiePrefix,
  strictHostCookies = false,
  logger,
}: AuthConfig<Plugins>) {
  return betterAuth({
    database: authDatabase(orm),
    secret,
    baseURL: publicUrl,
    basePath: "/api/auth",
    emailAndPassword: {
      enabled: passwordSignIn,
      disableSignUp: true,
      minPasswordLength: PASSWORD_LENGTH.min,
      maxPasswordLength: PASSWORD_LENGTH.max,
      sendResetPassword: sendResetPassword && (({ user, token }) => sendResetPassword(user, token)),
      resetPasswordTokenExpiresIn: RESET_PASSWORD_SECONDS,
      // A reset may follow a stolen password, so it signs out every browser.
      revokeSessionsOnPasswordReset: true,
    },
    // Only the hash of a reset token is stored, so a database read cannot take over an account.
    verification: {
      storeIdentifier: { default: "plain", overrides: { "reset-password:": "hashed" } },
    },
    plugins,
    trustedOrigins,
    disabledPaths: passwordSignIn ? [] : PASSWORD_PATHS,
    telemetry: { enabled: false },
    advanced: {
      // Better Auth skips its origin check under test runners; keep it on so tests see production behaviour.
      disableOriginCheck: false,
      // Without a public URL the protocol is unknown, and a Secure cookie would be
      // dropped by browsers on plain HTTP; HTTPS installs use an https public URL.
      // Better Auth's own switch would add `__Secure-` before `__Host-`.
      useSecureCookies:
        !strictHostCookies && publicUrl !== undefined && new URL(publicUrl).protocol === "https:",
      cookiePrefix,
      defaultCookieAttributes: strictHostCookies ? { secure: true, sameSite: "strict" } : undefined,
    },
    logger: {
      log: (level, _message, ...details: unknown[]) => {
        logger[level]({ details: safeAuthLogDetails(details) }, "Better Auth reported an issue");
      },
    },
  });
}

/** Better Auth's storage on `orm`, which may be a transaction. */
export function authDatabase(orm: Orm | OrmTransaction) {
  return drizzleAdapter(orm, {
    provider: "pg",
    schema,
    transaction: true,
  });
}

/** Keeps error names and codes from Better Auth logs; raw arguments may carry secrets. */
function safeAuthLogDetails(details: unknown[]): Record<string, string>[] {
  return details.flatMap((detail) => {
    if (!(detail instanceof Error)) return [];
    const safe: Record<string, string> = { name: detail.name };
    if ("code" in detail && typeof detail.code === "string") safe.code = detail.code;
    return [safe];
  });
}
