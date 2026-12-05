const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * `raw` as a canonical origin (`https://host[:port]`, no trailing slash), or null when
 * it has a path, query, fragment or credentials. Plain http is allowed only on
 * loopback hosts, for local tests.
 */
export function parseOrigin(raw: string): string | null {
  const origin = parseHttpOrigin(raw);
  if (origin === null) {
    return null;
  }
  const url = new URL(origin);
  return url.protocol === "https:" || LOOPBACK_HOSTS.has(url.hostname) ? origin : null;
}

/** `raw` as a canonical http or https origin on any host, or null as `parseOrigin`. */
export function parseHttpOrigin(raw: string): string | null {
  if (!URL.canParse(raw)) {
    return null;
  }
  const url = new URL(raw);
  const isBare =
    url.username === "" &&
    url.password === "" &&
    url.pathname === "/" &&
    url.search === "" &&
    url.hash === "";
  return (url.protocol === "https:" || url.protocol === "http:") && isBare ? url.origin : null;
}
