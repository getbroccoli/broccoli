import { createHash } from "node:crypto";

import {
  earlierRunCookieExpiries,
  keepRunCookies,
  sandboxCookiePrefix,
  setsRunCookie,
} from "./sandboxCookies";
import type { SandboxSlot } from "../../sandboxSites";
import { REVIEW_BOOTSTRAP_PATH } from "./sandboxReview";

/** What the runner parent knows of its one run, fixed for the runner's life. */
export interface BrowserAdmission {
  slot: SandboxSlot;
  runId: string;
  /** The run's own origin; null serves it on the slot port, for trusted demos only. */
  origin: string | null;
  /**
   * True only when `origin` is the run's own host that the claim approved, so other hosts and sites
   * are kept out.
   */
  ownSite: boolean;
  /** The web shell's import map hash, which the policy allows as the only inline script. */
  importMapHash: string;
}

/** A browser's request, its header names lowercased as Node gives them. */
export interface BrowserRequest {
  method: string;
  path: string;
  headers: Readonly<Record<string, string | string[] | undefined>>;
}

/** The parent's answer of its own, or the request forwarded with only the run's cookies. */
export type AdmissionDecision =
  { kind: "REFUSED"; status: 403 | 404 | 421 } | { kind: "FORWARDED"; cookie: string | undefined };

/** HTTP slot origins may lack Fetch Metadata. A custom header still requires a same-origin fetch. */
export function admitsReviewRequest(
  run: BrowserAdmission,
  headers: BrowserRequest["headers"],
): boolean {
  const site = headers["sec-fetch-site"];
  return (
    site === "same-origin" ||
    (run.origin === null && site === undefined && headers["x-sandbox-review"] === "1")
  );
}

/**
 * The parent's one decision on each browser request to a slot. Headers can only refuse: what a run
 * may do comes from its claim. On its own site the run serves only its host, and other sites reach
 * only the sign-in page, without cookies; the ticket in its fragment never reaches a server.
 */
export function admitRequest(run: BrowserAdmission, request: BrowserRequest): AdmissionDecision {
  const header = (name: string) => single(request.headers[name]);
  if (header("service-worker") === "script") {
    return { kind: "REFUSED", status: 404 };
  }
  const cookie = header("cookie") ?? "";
  if (!run.ownSite || run.origin === null) {
    return { kind: "FORWARDED", cookie: keepRunCookies(cookie, runCookiePrefix(run)) };
  }
  if (header("host")?.toLowerCase() !== new URL(run.origin).host) {
    return { kind: "REFUSED", status: 421 };
  }
  const site = header("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") {
    return isSignInNavigation(request.method, request.path, header("sec-fetch-mode"))
      ? { kind: "FORWARDED", cookie: undefined }
      : { kind: "REFUSED", status: 403 };
  }
  return { kind: "FORWARDED", cookie: keepRunCookies(cookie, runCookiePrefix(run)) };
}

/**
 * The child's answer headers for the browser: without those that could weaken the policy or touch
 * other cookies, then the policy. A port-mode sign-in also expires the slot's earlier-run cookies.
 */
export function childAnswerHeaders(
  run: BrowserAdmission,
  answer: { request: BrowserRequest; status: number; headers: [string, string][] },
): [string, string][] {
  const prefix = runCookiePrefix(run);
  const kept = answer.headers.filter(([name, value]) => {
    const key = name.toLowerCase();
    return (
      !DROPPED_CHILD_HEADERS.has(key) && (key !== "set-cookie" || setsRunCookie(value, prefix))
    );
  });
  const expiries =
    run.origin === null && isSignedIn(answer.request, answer.status)
      ? earlierRunCookieExpiries(single(answer.request.headers.cookie) ?? "", run.slot, run.runId)
      : [];
  return [
    ...kept,
    ...expiries.map((value): [string, string] => ["Set-Cookie", value]),
    ...policyHeaders(run.importMapHash),
  ];
}

/** The policy every slot answer carries, the parent's own included. */
export function policyHeaders(importMapHash: string): [string, string][] {
  return [
    ["Content-Security-Policy", contentSecurityPolicy(importMapHash)],
    ["Cross-Origin-Opener-Policy", "same-origin"],
  ];
}

/** The page policy: only the run's own origin and the shell's import map; no worker, frame host or plugin. */
export function contentSecurityPolicy(importMapHash: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'sha256-${importMapHash}'`,
    // The toast library adds a <style> element; inline styles load nothing from elsewhere.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'none'",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * The base64 SHA-256 of the web shell's import map, the exact text inside its one
 * `<script type="importmap">`. Throws unless the shell has exactly one.
 */
export function importMapHash(indexHtml: string): string {
  const start = indexHtml.indexOf(IMPORT_MAP_TAG);
  const end = indexHtml.indexOf("</script>", start + IMPORT_MAP_TAG.length);
  if (start === -1 || end === -1 || importMapScripts(indexHtml) !== 1) {
    throw new Error("index.html must have exactly one import map");
  }
  return createHash("sha256")
    .update(indexHtml.slice(start + IMPORT_MAP_TAG.length, end), "utf8")
    .digest("base64");
}

/** How many `<script` start tags, in any case, name `importmap`; one pass over the shell. */
function importMapScripts(html: string): number {
  const lower = html.toLowerCase();
  let count = 0;
  for (let at = lower.indexOf("<script"); at !== -1;) {
    const tagEnd = lower.indexOf(">", at);
    if (lower.slice(at, tagEnd === -1 ? undefined : tagEnd).includes("importmap")) {
      count++;
    }
    at = tagEnd === -1 ? -1 : lower.indexOf("<script", tagEnd);
  }
  return count;
}

const IMPORT_MAP_TAG = '<script type="importmap">';

/** Child headers that could weaken the policy: the parent alone decides them. */
const DROPPED_CHILD_HEADERS = new Set([
  "clear-site-data",
  "service-worker-allowed",
  "cross-origin-opener-policy",
]);

/** The ticket entry: the only page another site may open, never with cookies. */
const SIGN_IN_PATH = "/sign-in";

/** The sandbox sign-in, which answers 303 with the session cookie. */
const SIGN_IN_ENDPOINT = "/api/auth/sandbox/sign-in";

function runCookiePrefix(run: BrowserAdmission): string {
  return sandboxCookiePrefix(run.slot, run.runId, run.ownSite);
}

function isSignInNavigation(method: string, path: string, mode: string | undefined): boolean {
  return (
    method === "GET" &&
    (path === SIGN_IN_PATH || path === REVIEW_BOOTSTRAP_PATH) &&
    mode === "navigate"
  );
}

export function isSignedIn(request: BrowserRequest, status: number): boolean {
  return (
    request.method === "POST" &&
    request.path.split("?", 1)[0] === SIGN_IN_ENDPOINT &&
    status === 303
  );
}

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join("; ") : value;
}
