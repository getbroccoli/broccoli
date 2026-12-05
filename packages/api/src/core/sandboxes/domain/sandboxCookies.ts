import type { SandboxSlot } from "./sandboxValues";

/**
 * Each slot's cookie prefix: a sandbox's cookies are `<prefix>.<name>`, or `__Secure-<prefix>.<name>`
 * over HTTPS. Browsers send a host's cookies to every port, so each slot needs names of its own.
 */
const SANDBOX_COOKIE_PREFIXES = {
  AGENT: "broccoli-sandbox",
  PEOPLE: "broccoli-people-sandbox",
} as const satisfies Record<SandboxSlot, string>;

/** The cookie prefix of a sandbox in `slot`. */
export function sandboxCookiePrefix(slot: SandboxSlot): string {
  return SANDBOX_COOKIE_PREFIXES[slot];
}

/** A `Cookie` header with only the slot's own cookies, in order; undefined when none remain. */
export function keepSandboxCookies(header: string, slot: SandboxSlot): string | undefined {
  const kept = header
    .split(";")
    .map((pair) => pair.trim())
    .filter((cookie) => isSlotCookie(cookie, slot));
  return kept.length > 0 ? kept.join("; ") : undefined;
}

/** Whether a `Set-Cookie` value sets one of the slot's own cookies. */
export function setsSandboxCookie(setCookie: string, slot: SandboxSlot): boolean {
  return isSlotCookie(setCookie.trimStart(), slot);
}

function isSlotCookie(cookie: string, slot: SandboxSlot): boolean {
  const own = `${sandboxCookiePrefix(slot)}.`;
  return cookie.startsWith(own) || cookie.startsWith(`__Secure-${own}`);
}
