import { getByPath } from "@json-render/core";

/** The state paths the server fills for each visit: the run's subject, the viewer, and the steps' values. */
const SERVER_FILLED_ROOTS = ["/run", "/me", "/steps"];

/** The value at a page state path, as the page's own state reads it; undefined when absent. */
export function stateValueAt(state: unknown, path: string): unknown {
  return getByPath(state, path);
}

/** Whether a state path is one the server fills, or lies under one, so the page may not write it. */
export function isServerFilledPath(path: string): boolean {
  return SERVER_FILLED_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
}
