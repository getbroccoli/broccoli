import type { SandboxSlot } from "../../sandboxSites";

/**
 * The cookie prefix of one run in its slot: `broccoli-sandbox-<slot>-<run id>`, with `__Host-` on
 * the run's own HTTPS host. Browsers send a host's cookies to every port, so each run names its own.
 */
export function sandboxCookiePrefix(slot: SandboxSlot, runId: string, secure = false): string {
  const plain = `${SANDBOX_COOKIE_PREFIX}-${slot.toLowerCase()}-${runId}`;
  return secure ? `__Host-${plain}` : plain;
}

/** A `Cookie` header with only the cookies under `prefix`, in order; undefined when none remain. */
export function keepRunCookies(header: string, prefix: string): string | undefined {
  const kept = cookiePairs(header).filter((pair) => pair.startsWith(`${prefix}.`));
  return kept.length > 0 ? kept.join("; ") : undefined;
}

/** Whether a `Set-Cookie` value sets a cookie under `prefix`: its first pair must name one. */
export function setsRunCookie(setCookie: string, prefix: string): boolean {
  const pair = setCookie.split(";", 1)[0]!;
  const separator = pair.indexOf("=");
  return separator !== -1 && pair.slice(0, separator).trim().startsWith(`${prefix}.`);
}

/**
 * `Set-Cookie` values that expire the cookies in `header` of the slot's earlier runs, and in the
 * agent slot the unbound names; never another slot's, live's or any other name.
 */
export function earlierRunCookieExpiries(
  header: string,
  slot: SandboxSlot,
  runId: string,
): string[] {
  const runCookie = new RegExp(
    `^(?:__Host-)?${SANDBOX_COOKIE_PREFIX}-${slot.toLowerCase()}-([0-9a-f-]{36})\\.`,
  );
  const names = cookiePairs(header)
    .map((pair) => pair.split("=", 1)[0]!)
    .filter((name) => {
      const run = runCookie.exec(name);
      return run
        ? run[1] !== runId
        : slot === "AGENT" && name.startsWith(`${SANDBOX_COOKIE_PREFIX}.`);
    });
  return [...new Set(names)].map(
    (name) => `${name}=; Max-Age=0; Path=/${name.startsWith("__Host-") ? "; Secure" : ""}`,
  );
}

/** The family of every sandbox cookie name; one run's own names start with `sandboxCookiePrefix`. */
const SANDBOX_COOKIE_PREFIX = "broccoli-sandbox";

function cookiePairs(header: string): string[] {
  return header
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => pair !== "");
}
