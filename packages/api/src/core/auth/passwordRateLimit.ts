import { isIP } from "node:net";
import type express from "express";
import { Router } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

/** The deployment mode decides where a client address comes from. */
type Mode = "self_hosted" | "managed" | "sandbox";

/** Password attempts per address and minute: enough for a person who mistypes, little for guessing. */
const PASSWORD_ATTEMPTS_PER_MINUTE = 10;
/** Password attempts a whole managed instance may make when its ingress names no client. */
const MANAGED_PASSWORD_ATTEMPTS_PER_MINUTE = 300;
const WINDOW_MS = 60_000;
/** The header the managed ingress sets to the client's address, replacing any value sent. */
const MANAGED_CLIENT_ADDRESS = "X-Broccoli-Client-Addr";
const UNKNOWN_ADDRESS = "instance";

/** The endpoints that take or set a password, which no forwarded header may exempt from a count. */
const PASSWORD_PATHS = new Set([
  "/api/auth/sign-in/email",
  "/api/auth/reset-password",
  "/api/auth/change-password",
  "/api/auth/change-email",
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
      mode === "managed" && managedAddressOf(request) === null
        ? MANAGED_PASSWORD_ATTEMPTS_PER_MINUTE
        : PASSWORD_ATTEMPTS_PER_MINUTE,
    // A forwarded header is never the address, in either mode.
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

function keyOf(request: express.Request) {
  return managedAddressOf(request) ?? UNKNOWN_ADDRESS;
}

/** The managed ingress's client address, or null when it names none; IPv6 counts per /64. */
function managedAddressOf(request: express.Request) {
  const address = request.get(MANAGED_CLIENT_ADDRESS);
  return address && isIP(address) ? ipKeyGenerator(address, 64) : null;
}
