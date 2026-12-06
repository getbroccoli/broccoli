import { parse } from "tldts";

/** How a host's site is decided: its registrable domain under the Public Suffix List. */
export interface SitePolicy {
  parse(host: string): { domain: string | null; publicSuffix: string | null; isPrivate: boolean };
}

/**
 * The installed Public Suffix List, private section included, as browsers decide sites. Production
 * always uses it; only tests pass another policy.
 */
export const PUBLIC_SUFFIX_SITES: SitePolicy = {
  parse: (host) => {
    const { domain, publicSuffix, isPrivate } = parse(host, { allowPrivateDomains: true });
    return { domain, publicSuffix, isPrivate: isPrivate === true };
  },
};

/**
 * The slot's run URL in its `normalized` form when it is `https://*.<parent>[:port]` under a
 * private public suffix apart from live's host and site, or the `problem` that keeps it from use.
 */
export function readRunUrl(
  value: string,
  liveUrl: string | undefined,
  policy: SitePolicy,
): { normalized: string } | { problem: string } {
  const url = URL.parse(value);
  if (!url) {
    return { problem: "Must be a URL such as https://*.acme-sandbox.example" };
  }
  if (url.protocol !== "https:") {
    return { problem: "Must be https" };
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    return { problem: "Must have no user, path, query or fragment" };
  }
  const hostname = dnsName(url.hostname);
  const parent = hostname.startsWith("*.") ? hostname.slice(2) : "";
  if (parent === "" || parent.includes("*")) {
    return { problem: "Must start with *. followed by a name without *" };
  }
  const sample = `${SAMPLE_RUN_ID}.${parent}`;
  if (sample.length > MAX_HOST_LENGTH) {
    return { problem: "The name after *. is too long for a run host" };
  }
  const { domain, publicSuffix, isPrivate } = policy.parse(sample);
  if (!isPrivate || publicSuffix !== parent || domain !== sample) {
    return {
      problem: `${parent} isn't a private public suffix, so runs would share one site`,
    };
  }
  if (liveUrl === undefined) {
    return { problem: "Needs SELF_HOSTED_PUBLIC_URL" };
  }
  const liveHost = dnsName(new URL(liveUrl).hostname);
  if (overlaps(liveHost, parent) || overlaps(siteOf(liveHost, policy), parent)) {
    return { problem: "Must not contain live's host or lie under its site" };
  }
  return { normalized: `https://${hostname}${url.port ? `:${url.port}` : ""}` };
}

/** The run's own origin: its id as the first label under the slot's normalized run URL. */
export function runHostOrigin(runUrl: string, runId: string): string {
  return runUrl.replace("://*.", `://${runId}.`);
}

/** Whether the run's host is a site of its own, apart from live's site. */
export function isOwnSite(origin: string, liveUrl: string, policy: SitePolicy): boolean {
  const host = dnsName(new URL(origin).hostname);
  const site = siteOf(host, policy);
  return site === host && site !== siteOf(dnsName(new URL(liveUrl).hostname), policy);
}

/** Whether two normalized run URLs' parents overlap, one the other or under it, so their runs could be confused. */
export function runUrlsOverlap(first: string, second: string): boolean {
  return overlaps(runUrlParent(first), runUrlParent(second));
}

/** A run id of the longest form, to check the run hosts a parent gives. */
const SAMPLE_RUN_ID = "00000000-0000-4000-8000-000000000000";

/** The longest DNS name. */
const MAX_HOST_LENGTH = 253;

/** A host's site: its registrable domain, or the host itself for `localhost` or an IP. */
function siteOf(host: string, policy: SitePolicy): string {
  return policy.parse(host).domain ?? host;
}

/** A host as DNS names it, without the root's trailing dot, so one name has one form. */
function dnsName(host: string): string {
  return host.endsWith(".") ? host.slice(0, -1) : host;
}

/** Whether either host is the other or lies under it. */
function overlaps(host: string, parent: string): boolean {
  return host === parent || host.endsWith(`.${parent}`) || parent.endsWith(`.${host}`);
}

/** The parent after `*.` of a normalized run URL. */
function runUrlParent(runUrl: string): string {
  return new URL(runUrl.replace("://*.", "://")).hostname;
}
