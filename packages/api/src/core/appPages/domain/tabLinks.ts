import { type PageElement, type PageSpec, tabSlugOf } from "@getbroccoli/web-sdk/pages";

import type { CheckedAppPage } from "./checkAppPages";

/** The other pages this page's tabs open. */
export function tabPagesOf(spec: PageSpec): string[] {
  return [...new Set(tabsOf(spec).flatMap(({ page }) => page ?? []))];
}

/**
 * Why a tab cannot open the page it names: its module lacks the page or the profile, or the page
 * takes params or has no tab of its own with that label; null when every tab can.
 */
export function tabLinkProblem(
  spec: PageSpec,
  pages: readonly CheckedAppPage[],
  declaresProfile: (name: string) => boolean,
): string | null {
  for (const { key, label, page: path, requiresProfile } of tabsOf(spec)) {
    if (path === undefined) continue;
    const page = pages.find((one) => one.path === path);
    if (!page) return `element ${key} opens page ${path}, which its module does not declare`;
    if (page.segments.some(({ kind }) => kind === "param"))
      return `element ${key} opens page ${path}, which takes params`;
    const slug = tabSlugOf(label);
    if (!tabsOf(page.spec).some((tab) => !tab.page && tabSlugOf(tab.label) === slug))
      return `element ${key} opens page ${path}, which has no tab "${label}" of its own`;
    if (requiresProfile !== undefined && !declaresProfile(requiresProfile))
      return `element ${key} has a requiresProfile that names no profile its module declares`;
  }
  return null;
}

/** The spec without the tabs that ask for a profile the viewer does not hold. */
export function withHeldTabs(spec: PageSpec, holds: (profile: string) => boolean): PageSpec {
  const hidden = new Set(
    tabsOf(spec).flatMap(({ key, requiresProfile }) =>
      requiresProfile === undefined || holds(requiresProfile) ? [] : key,
    ),
  );
  if (hidden.size === 0) return spec;
  const kept = Object.entries(spec.elements).filter(([key]) => !hidden.has(key));
  const withoutHidden = (element: PageElement): PageElement => ({
    ...element,
    children: element.children.filter((child) => !hidden.has(child)),
  });
  return {
    ...spec,
    elements: Object.fromEntries(kept.map(([key, element]) => [key, withoutHidden(element)])),
  };
}

function tabsOf({ elements }: PageSpec) {
  return Object.entries(elements).flatMap(([key, element]) =>
    element.type === "Tab" ? [{ key, ...element.props }] : [],
  );
}
