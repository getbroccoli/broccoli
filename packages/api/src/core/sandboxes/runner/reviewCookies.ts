import { createHash, randomBytes } from "node:crypto";
import { earlierRunCookieExpiries, sandboxCookiePrefix, type BrowserAdmission } from "../domain";

export function reviewCookies(run: BrowserAdmission) {
  const secure = run.origin !== null;
  const sessionName = `${sandboxCookiePrefix(run.slot, run.runId, secure)}.session_token`;
  const reviewName = `${secure ? "__Host-" : ""}broccoli-review-${run.slot.toLowerCase()}-${run.runId}`;
  const secureAttribute = secure ? "; Secure" : "";
  return {
    read(header: string) {
      const session = namedCookie(header, sessionName);
      const review = namedCookie(header, reviewName);
      return session && review
        ? { session, digest: digest(review), fingerprint: digest(session) }
        : null;
    },
    issue(child: string[], requestCookie: string, expiresAt: string, origin: string) {
      const cookieSecurity = new URL(origin).protocol === "https:" ? "; Secure" : "";
      const session = namedCookie(
        child.map((cookie) => cookie.split(";", 1)[0]!).join("; "),
        sessionName,
      );
      if (!session) return null;
      const maxAge = Math.floor((Date.parse(expiresAt) - Date.now()) / 1000);
      if (!(maxAge > 0)) return null;
      const proof = randomBytes(32).toString("base64url");
      return {
        digest: digest(`${reviewName}=${proof}`),
        fingerprint: digest(session),
        cookies: [
          `${session}; Path=/; HttpOnly; SameSite=${secure ? "Strict" : "Lax"}${cookieSecurity}`,
          `${reviewName}=${proof}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${cookieSecurity}`,
          ...(secure ? [] : earlierRunCookieExpiries(requestCookie, run.slot, run.runId)),
        ],
      };
    },
    expire: () => `${reviewName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict${secureAttribute}`,
  };
}

function namedCookie(header: string, name: string): string | null {
  const cookies = header
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith(name + "="));
  if (cookies.length !== 1) return null;
  const value = cookies[0]!.slice(name.length + 1);
  return /^[\w.%~+/=-]{1,512}$/.test(value) ? cookies[0]! : null;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
