import { evaluateVisibility, resolvePropValue } from "@json-render/core";
import { childKeysOf } from "./pageState";
import { MAX_LIST_FILTERS, type RecordListFilter, type RecordListProps } from "./pageCatalog";
import type { PageElement, PageSpec } from "./parsePageSpec";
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
      const fromState = view.filter?.find(readsState);
      if (fromState) {
        return `element ${key} has a view condition that reads page state on field ${fromState.field}; put it on the list's filter.`;
      }
    }
  }
  return null;
}

/** Whether a condition's value is read from the page state, which a saved view cannot hold. */
function readsState({
  equals,
  in: values = [],
  notIn: notInValues = [],
  from,
  to,
}: RecordListFilter): boolean {
  return [equals, from, to, ...values, ...notInValues].some(
    (value) => typeof value === "object" && value !== null && "$state" in value,
  );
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

/** The visible list with view tabs, with its fixed conditions filled from the open page. */
export function pageListWithViews(
  { root, elements }: PageSpec,
  state: Record<string, unknown>,
): RecordListProps | undefined {
  const context = { stateModel: state };
  function visit(key: string): RecordListProps | undefined {
    const element = elements[key];
    if (!element || !evaluateVisibility(element.visible, context)) return;
    if (isMainList(element) && element.props.views?.length) {
      const filter = resolvePropValue(element.props.filter, context) as RecordListProps["filter"];
      return { ...element.props, filter };
    }
    for (const child of childKeysOf(element)) {
      const list = visit(child);
      if (list) return list;
    }
  }
  return visit(root);
}
