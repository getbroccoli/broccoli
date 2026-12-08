const LINK_SCHEMES = ["http:", "https:", "mailto:"];
const IMAGE_SCHEMES = ["http:", "https:", "attachment:"];

/** Keeps a Markdown address only when its scheme is safe for `key`; otherwise returns "". */
export function markdownUrl(url: string, key: "href" | "src"): string {
  const schemes = key === "href" ? LINK_SCHEMES : IMAGE_SCHEMES;
  const address = url.trim().toLowerCase();

  return schemes.some((scheme) => address.startsWith(scheme)) ? url : "";
}
