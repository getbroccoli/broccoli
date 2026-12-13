import { isMainList } from "./mainListProblem";
import { PAGE_CATALOG, type PageComponent } from "./pageCatalog";
import { childKeysOf } from "./pageState";
import type { PageElement } from "./parsePageSpec";

/** Most elements a page may hold or show, to keep pages small. */
export const MAX_ELEMENTS = 100;

/** Most levels of elements from the root down, the root being the first. */
const MAX_DEPTH = 8;

/** The first problem under the root. The count bounds the walk across shared children. */
export function nestingProblem(root: string, elements: Record<string, PageElement>): string | null {
  let shown = 0;
  const shownMainLists = new Set<string>();
  const walk = (key: string, path: readonly string[], repeated: boolean): string | null => {
    if (path.includes(key)) return `element ${key} contains itself.`;
    if (path.length === MAX_DEPTH) return `nests elements more than ${MAX_DEPTH} deep.`;
    if (++shown > MAX_ELEMENTS) return `shows more than ${MAX_ELEMENTS} elements.`;
    const element = elements[key]!;
    if (element.type === "Menu" && path.length === 0)
      return `element ${key} is a Menu, which belongs in Page.actions, RecordList.actions or RecordList.bulkActions.`;
    if (isMainList(element)) {
      if (repeated || shownMainLists.has(key))
        return `element ${key} shows more than once; a page has at most one list with views, a toolbar or a filter bar.`;
      shownMainLists.add(key);
    }
    for (const child of childKeysOf(element)) {
      const problem = walk(
        child,
        [...path, key],
        repeated || (element.repeat !== undefined && element.children.includes(child)),
      );
      if (problem) return problem;
    }
    return null;
  };
  return walk(root, [], false);
}

/** The first child of a type its parent or slot does not take. */
export function childTypeProblem(elements: Record<string, PageElement>): string | null {
  for (const [key, element] of Object.entries(elements)) {
    const { type, slots } = element;
    if (type === "RecordList" && slots?.bulkActions && !element.props.bulkSelection)
      return `element ${key} fills slot bulkActions, which needs bulkSelection.`;
    if (type === "RecordList" && element.props.bulkSetFields && !element.props.bulkSelection)
      return `element ${key} sets bulkSetFields, which needs bulkSelection.`;
    const wrongChild = element.children.find((child) =>
      type === "Menu" ? elements[child]!.type !== "Button" : elements[child]!.type === "Menu",
    );
    if (wrongChild !== undefined) {
      const child = wrongChild || '""';
      return type === "Menu"
        ? `element ${key || '""'} puts ${child} among its children, which take only Button.`
        : `element ${key || '""'} puts ${child} among its children, which do not take Menu.`;
    }
    for (const [slot, keys] of Object.entries(slots ?? {})) {
      const takes = slotsOf(type)[slot];
      const wrong = keys.find((child) =>
        takes ? !takes.includes(elements[child]!.type) : elements[child]!.type === "Menu",
      );
      if (wrong !== undefined) {
        const child = wrong || '""';
        return takes
          ? `element ${key || '""'} puts ${child} in slot ${slot}, which takes only ${takes.join(", ")}.`
          : `element ${key || '""'} puts ${child} in slot ${slot}, which does not take Menu.`;
      }
    }
  }
  return null;
}

/** A component's slots by name, each with the components it takes, or null for any. */
export function slotsOf(type: PageComponent): Record<string, readonly string[] | null> {
  const component = PAGE_CATALOG[type];
  return "slots" in component ? component.slots : {};
}
