/** The sandbox server's cookie prefix: its cookies are `broccoli-sandbox.<name>`, and only they reach it. */
export const SANDBOX_COOKIE_PREFIX = "broccoli-sandbox";

/** A `Cookie` header with only the sandbox's own cookies, in order; undefined when none remain. */
export function keepSandboxCookies(header: string): string | undefined {
  const kept = header
    .split(";")
    .map((pair) => pair.trim())
    .filter(isSandboxCookie);
  return kept.length > 0 ? kept.join("; ") : undefined;
}

/** Whether a `Set-Cookie` value sets one of the sandbox's own cookies. */
export function setsSandboxCookie(setCookie: string): boolean {
  return isSandboxCookie(setCookie.trimStart());
}

function isSandboxCookie(cookie: string): boolean {
  return cookie.startsWith(`${SANDBOX_COOKIE_PREFIX}.`);
}
