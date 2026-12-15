import { useEffect } from "react";

/**
 * Points the page's tab icon at `iconUrl`, such as the company logo, and brings back Broccoli's
 * default icons when it is empty or the calling frame unmounts.
 */
export function useFavicon(iconUrl: string | null | undefined): void {
  useEffect(() => {
    replaceFavicons(iconUrl ? [{ href: iconUrl }] : DEFAULT_FAVICONS);
    return () => replaceFavicons(DEFAULT_FAVICONS);
  }, [iconUrl]);
}

type FaviconLink = { href: string; type?: string; sizes?: string };

const DEFAULT_FAVICONS: readonly FaviconLink[] = [
  { href: "/favicon.svg", type: "image/svg+xml" },
  { href: "/favicon.ico", sizes: "32x32" },
];

function replaceFavicons(icons: readonly FaviconLink[]): void {
  for (const link of document.head.querySelectorAll('link[rel="icon"]')) link.remove();
  for (const { href, type, sizes } of icons) {
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = href;
    if (type) link.type = type;
    if (sizes) link.sizes = sizes;
    document.head.append(link);
  }
}
