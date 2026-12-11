/**
 * `value` when it is a path on this origin, else `/`: browsers strip control characters before
 * they parse it, so `/\t/elsewhere.example.com` would otherwise reach another host.
 */
export function sameOriginPath(value: string): string {
  const stays =
    value.startsWith("/") &&
    !hasControlCharacter(value) &&
    URL.canParse(value, "http://x") &&
    new URL(value, "http://x").origin === "http://x";
  return stays ? value : "/";
}

/** A browser strips these before it parses a URL, so `/\t/elsewhere` would otherwise leave the host. */
function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x20 || code === 0x7f;
  });
}
