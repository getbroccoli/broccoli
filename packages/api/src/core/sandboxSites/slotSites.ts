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

/** Whether a slot's runs may share one site under a registrable domain, rather than each own one. */
export interface RunSites {
  sharedSite: boolean;
}

/**
 * The slot's run URL in its `normalized` form when it is `https://*.<parent>[:port]` under a
 * private public suffix, or with `sharedSite` under a registrable domain, apart from live's host
 * and site; otherwise the `problem` that keeps it from use.
 */
export function readRunUrl(
  value: string,
  liveUrl: string | undefined,
  policy: SitePolicy,
  { sharedSite }: RunSites,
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
  const ownSites = isPrivate && publicSuffix === parent && domain === sample;
  // A shared parent needs a registrable domain of its own, so a bare suffix such as `com` stays refused.
  const sharedUnderDomain = sharedSite && policy.parse(parent).domain !== null;
  if (!ownSites && !sharedUnderDomain) {
    return {
      problem: sharedSite
        ? `${parent} isn't a private public suffix or a name under a registrable domain`
        : `${parent} isn't a private public suffix, so runs would share one site`,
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

/** Whether the run's host is apart from live's site, and a site of its own unless runs share one. */
export function runSiteAllowed(
  origin: string,
  { liveUrl, sites, sharedSite }: { liveUrl: string; sites: SitePolicy } & RunSites,
): boolean {
  const host = dnsName(new URL(origin).hostname);
  const site = siteOf(host, sites);
  return (
    (sharedSite || site === host) && site !== siteOf(dnsName(new URL(liveUrl).hostname), sites)
  );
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
