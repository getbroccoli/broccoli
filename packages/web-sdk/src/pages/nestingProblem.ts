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
    if (path.length === 0 && hasRestrictedPlacement(element.type))
      return `element ${key} is a ${element.type}, which belongs in ${PLACES[element.type]}.`;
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
  const subMenus = subMenusOf(elements);
  for (const [key, element] of Object.entries(elements)) {
    const { type, slots } = element;
    if (type === "RecordList" && slots?.bulkActions && !element.props.bulkSelection)
      return `element ${key} fills slot bulkActions, which needs bulkSelection.`;
    if (type === "RecordList" && element.props.bulkSetFields && !element.props.bulkSelection)
      return `element ${key} sets bulkSetFields, which needs bulkSelection.`;
    if (element.type === "Menu" && subMenus.has(key) && !element.props.label) {
      return `element ${key || '""'} is a sub-menu, which needs a label.`;
    }
    const wrongChild = element.children.find(
      (child) => !childFits(type, elements[child]!.type, subMenus.has(key)),
    );
    if (wrongChild !== undefined) {
      const child = wrongChild || '""';
      if (type !== "Menu") {
        return `element ${key || '""'} puts ${child} among its children, which do not take ${elements[wrongChild]!.type}.`;
      }
      const takes = subMenus.has(key) ? "Button" : "Button, Menu and RecordColour";
      return `element ${key || '""'} puts ${child} among its children, which take only ${takes}.`;
    }
    for (const [slot, keys] of Object.entries(slots ?? {})) {
      const takes = slotsOf(type)[slot];
      const wrong = keys.find((child) =>
        takes
          ? !takes.includes(elements[child]!.type)
          : hasRestrictedPlacement(elements[child]!.type),
      );
      if (wrong !== undefined) {
        const child = wrong || '""';
        return takes
          ? `element ${key || '""'} puts ${child} in slot ${slot}, which takes only ${takes.join(", ")}.`
          : `element ${key || '""'} puts ${child} in slot ${slot}, which does not take ${elements[wrong]!.type}.`;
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

/** Menus listed by a Menu: each opens beside that item, and holds only Buttons. */
function subMenusOf(elements: Record<string, PageElement>): Set<string> {
  const nested = new Set<string>();
  for (const element of Object.values(elements)) {
    if (element.type !== "Menu") continue;
    for (const child of element.children) {
      if (elements[child]?.type === "Menu") nested.add(child);
    }
  }
  return nested;
}

/** Whether a parent may hold this child. A sub-menu holds Buttons; a menu also holds sub-menus and RecordColour. */
function childFits(parent: string, child: string, nestedMenu: boolean): boolean {
  if (parent === "Menu")
    return child === "Button" || (hasRestrictedPlacement(child) && !nestedMenu);
  return !hasRestrictedPlacement(child);
}

function hasRestrictedPlacement(type: string): type is keyof typeof PLACES {
  return Object.hasOwn(PLACES, type);
}

/** The components that show only in certain places, each with those places. */
const PLACES = {
  Menu: "Page.actions, RecordList.actions or RecordList.bulkActions",
  RecordColour: "a Menu",
} as const;
