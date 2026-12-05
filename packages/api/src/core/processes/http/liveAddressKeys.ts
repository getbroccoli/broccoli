/** The key every address beyond the bound counts under together. */
const OVERFLOW = "overflow";

/**
 * The keys client addresses count under, at most `max` of them live: an address seen in this
 * window or the one before keeps its own key, and so its count; a new address beyond `max` shares
 * the overflow key, so many addresses cannot grow the counts without bound.
 */
export function createLiveAddressKeys({
  max,
  windowMs,
  now,
}: {
  max: number;
  windowMs: number;
  now: () => number;
}) {
  let window = Math.floor(now() / windowMs);
  let current = new Set<string>();
  let previous = new Set<string>();
  const rotate = () => {
    const at = Math.floor(now() / windowMs);
    if (at === window) return;
    previous = at === window + 1 ? current : new Set();
    current = new Set();
    window = at;
  };
  return {
    keyOf(address: string): string {
      rotate();
      const live = current.has(address) || previous.has(address);
      if (!live && current.size + previous.size >= max) return OVERFLOW;
      previous.delete(address);
      current.add(address);
      return address;
    },
  };
}
