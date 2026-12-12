import { isMainList } from "./mainListProblem";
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
    if (isMainList(element)) {
      if (repeated || shownMainLists.has(key))
        return `element ${key} shows more than once; a page has at most one list with views or a toolbar.`;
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
