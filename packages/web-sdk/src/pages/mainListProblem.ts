import { MAX_LIST_FILTERS } from "./pageCatalog";
import type { PageElement } from "./parsePageSpec";
import { tabSlugOf } from "./tabSlugOf";

/** The first problem with the list whose views, toolbar or filter bar use the page address. */
export function mainListProblem(elements: Record<string, PageElement>): string | null {
  let hasMainList = false;
  for (const [key, element] of Object.entries(elements)) {
    if (!isMainList(element)) continue;
    const { views, filter = [] } = element.props;
    if (hasMainList)
      return `element ${key} is a second list with views, a toolbar or a filter bar; a page has at most one.`;
    hasMainList = true;
    const slugs = new Set<string>();
    for (const view of views ?? []) {
      const slug = tabSlugOf(view.name);
      if (!slug) return `element ${key} has a view name with no letter or digit.`;
      if (slugs.has(slug)) return `element ${key} has two views named ${slug}.`;
      slugs.add(slug);
      if (filter.length + (view.filter?.length ?? 0) > MAX_LIST_FILTERS) {
        return `element ${key} has more than ${MAX_LIST_FILTERS} combined filters in view ${view.name}.`;
      }
    }
  }
  return null;
}

/** Whether the list's views, toolbar or filter bar use the page address. */
export function isMainList(
  element: PageElement,
): element is Extract<PageElement, { type: "RecordList" }> {
  return (
    element.type === "RecordList" &&
    Boolean(element.props.views || element.props.toolbar || element.props.filterBar)
  );
}
