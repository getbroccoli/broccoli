import { useEffect } from "react";

/**
 * Points the page's tab icon at `iconUrl`, such as the company logo, and brings back Broccoli's
 * default icons when it is empty or the calling frame unmounts.
 */
export function useFavicon(iconUrl: string | null | undefined): void {
  useEffect(() => {
    if (!iconUrl) return;
    const defaultIcons = Array.from(
      document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]'),
    );
    for (const link of defaultIcons) link.remove();
    const icon = createIconLink(iconUrl);
    document.head.append(icon);
    return () => {
      icon.remove();
      document.head.append(...defaultIcons);
    };
  }, [iconUrl]);
}

function createIconLink(href: string): HTMLLinkElement {
  const link = document.createElement("link");
  link.rel = "icon";
  link.href = href;
  return link;
}
