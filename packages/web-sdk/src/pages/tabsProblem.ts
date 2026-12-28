import type { PageKind, PagePropsOf } from "./pageCatalog";
import type { PageElement } from "./parsePageSpec";
import { tabSlugOf } from "./tabSlugOf";

/**
 * Why the page's tabs cannot render: a Tabs holds only Tabs and there is at most one, each tab's
 * label gives an address of its own; null when they can.
 */
export function tabsProblem(elements: Record<string, PageElement>): string | null {
  const entries = Object.entries(elements);
  const tabs = entries.filter(([, { type }]) => type === "Tabs");
  return (
    childOfTabsProblem(entries, elements) ??
    strayTabProblem(entries, tabs) ??
    secondTabsProblem(tabs) ??
    labelProblem(entries) ??
    repeatedSlugProblem(tabs, elements)
  );
}

/** Why a tab cannot link to a page, worded to follow "element <key> "; null when it can or does not. */
export function tabLinkProblem(
  { page, count, hideWhenEmpty, requiresProfile }: PagePropsOf<"Tab">,
  children: readonly string[],
  kind: PageKind,
): string | null {
  if (page === undefined) {
    return requiresProfile === undefined ? null : "sets requiresProfile without a page to open.";
  }
  if (kind !== "app") return "opens a page, which is only for pages in the main layout.";
  return children.length > 0 || count !== undefined || hideWhenEmpty !== undefined
    ? "opens a page, so it takes no children, count or hideWhenEmpty."
    : null;
}

/** The first child of a Tabs that is not a Tab, as json-render renders any child it is given. */
function childOfTabsProblem(
  entries: [string, PageElement][],
  elements: Record<string, PageElement>,
): string | null {
  for (const [key, { type, children }] of entries) {
    if (type !== "Tabs") continue;
    const wrong = children.find((child) => elements[child]?.type !== "Tab");
    if (wrong !== undefined) {
      const found = elements[wrong]!.type;
      return `element ${key} names child ${wrong}, which is a ${found}; a Tabs takes only Tab children.`;
    }
  }
  return null;
}

/** The first Tab no Tabs holds, which would render nowhere. */
function strayTabProblem(
  entries: [string, PageElement][],
  tabs: [string, PageElement][],
): string | null {
  const held = new Set(tabs.flatMap(([, { children }]) => children));
  const stray = entries.find(([key, { type }]) => type === "Tab" && !held.has(key));
  return stray ? `element ${stray[0]} is a Tab outside a Tabs.` : null;
}

/** The first Tabs after the first one: the page address holds one open tab. */
function secondTabsProblem(tabs: [string, PageElement][]): string | null {
  const second = tabs[1];
  return second ? `element ${second[0]} is a second Tabs; a page has at most one.` : null;
}

/** The first tab whose label leaves no address value to open it by. */
function labelProblem(entries: [string, PageElement][]): string | null {
  const tab = entries.find(([, element]) => labelOf(element) === "");
  return tab ? `element ${tab[0]} has a label with no letter or digit.` : null;
}

/** The first pair of tabs of a page's Tabs that would open at one address. */
function repeatedSlugProblem(
  tabs: [string, PageElement][],
  elements: Record<string, PageElement>,
): string | null {
  const [key, tabsElement] = tabs[0] ?? [];
  const slugs = (tabsElement?.children ?? []).map((child) => labelOf(elements[child]!));
  const slug = slugs.find((slug, at) => slugs.indexOf(slug) !== at);
  return key === undefined || slug == null
    ? null
    : `element ${key} has two tabs that open at ?tab=${slug}; give them different labels.`;
}

/** A tab's label as an address, or null for an element that is not a Tab. */
function labelOf(element: PageElement): string | null {
  return element.type === "Tab" ? tabSlugOf(element.props.label) : null;
}
