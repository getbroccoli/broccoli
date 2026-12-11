import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { type ClientAddressMode as Mode, managedClientAddressKey } from "../../utils";

/** Password attempts per address and minute: enough for a person who mistypes, little for guessing. */
const PASSWORD_ATTEMPTS_PER_MINUTE = 10;
/** Password attempts a whole managed instance may make when its ingress names no client. */
const MANAGED_PASSWORD_ATTEMPTS_PER_MINUTE = 300;
const WINDOW_MS = 60_000;
/** The header the managed ingress sets to the client's address, replacing any value sent. */
const UNKNOWN_ADDRESS = "instance";

/** The endpoints that take or set a password, which no forwarded header may exempt from a count. */
const PASSWORD_PATHS = new Set([
  "/api/auth/sign-in/email",
  "/api/auth/reset-password",
  "/api/auth/change-password",
  "/api/auth/change-email",
  "/api/auth/verify-password",
]);

/**
 * Counts the password endpoints before Better Auth runs them. Better Auth's own limiter keys on a
 * forwarded header a client controls, so this counts per socket address, or on managed per the
 * client address its ingress replaces; without one the whole instance shares a larger count.
 */
export function passwordRateLimit(mode: Mode): Router {
  const limit = rateLimit({
    windowMs: WINDOW_MS,
    limit: (request) =>
      mode === "managed" && managedClientAddressKey(request) === null
        ? MANAGED_PASSWORD_ATTEMPTS_PER_MINUTE
        : PASSWORD_ATTEMPTS_PER_MINUTE,
    // A forwarded header only counts when a self-hosted operator names its proxy; the managed
    // ingress replaces this header, and in self-hosted the default key is the socket address.
    validate: { xForwardedForHeader: false },
    ...(mode === "managed" && { keyGenerator: keyOf }),
  });
  return Router().post("/api/auth/{*path}", (request, response, next) => {
    // Better Auth resolves dot segments, so `/api/auth/./sign-in/email` must not skip the count.
    const path = new URL(request.originalUrl, "http://localhost").pathname;
    if (PASSWORD_PATHS.has(path)) {
      void limit(request, response, next);
    } else {
      next();
    }
  });
}

function keyOf(request: Parameters<typeof managedClientAddressKey>[0]) {
  return managedClientAddressKey(request) ?? UNKNOWN_ADDRESS;
}
