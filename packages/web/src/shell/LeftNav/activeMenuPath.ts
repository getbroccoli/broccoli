/**
 * The one main-menu destination the address belongs to: the longest match on whole path segments,
 * with the root matched only as itself.
 */
export function activeMenuPath(pathname: string, destinations: readonly string[]): string | null {
  const address = normalized(pathname);
  let active: { destination: string; segments: number } | null = null;
  for (const destination of destinations) {
    const target = normalized(destination);
    if (!isAtOrBelow(address, target)) continue;
    const segments = segmentCount(target);
    if (active && active.segments >= segments) continue;
    active = { destination, segments };
  }
  return active?.destination ?? null;
}

/** The address without its trailing slashes, so `/claims/` matches `/claims`. */
function normalized(path: string): string {
  return path.replace(/\/+$/, "") || "/";
}

/** Whether the address is the destination itself or sits below it. */
function isAtOrBelow(address: string, destination: string): boolean {
  if (destination === "/") return address === "/";
  return address === destination || address.startsWith(`${destination}/`);
}

/** How many whole segments the destination names, so the deepest match wins. */
function segmentCount(destination: string): number {
  return destination.split("/").filter(Boolean).length;
}
