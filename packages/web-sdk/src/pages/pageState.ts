import { getByPath, setByPath } from "@json-render/core";

import { type InputKind, MAX_INPUT_LENGTHS } from "./inputForm";
import type { PageElement, PageSpec } from "./parsePageSpec";

/** The state paths the server fills: the run's subject, the viewer, the steps' values, and the address's parts. */
const SERVER_FILLED_ROOTS = ["/run", "/me", "/steps", "/route"];

/** The value at a page state path, as the page's own state reads it; undefined when absent. */
export function stateValueAt(state: unknown, path: string): unknown {
  return getByPath(state, path);
}

/** Whether a state path is one the server fills, or lies under one, so the page may not write it. */
export function isServerFilledPath(path: string): boolean {
  return SERVER_FILLED_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
}

/** The keys of an element's children, then of the elements in its slots. */
export function childKeysOf({ children, slots }: PageElement): string[] {
  return [...children, ...Object.values(slots ?? {}).flat()];
}

/** An input a page shows: the state path it writes, its kind, and whether a condition may hide it. */
export interface PageInput {
  path: string;
  kind: InputKind;
  required: boolean;
  /** Its `InputForm` or an element above it has a `visible` condition or a `repeat`. */
  mayBeHidden: boolean;
}

/**
 * The inputs of the `InputForm`s the page shows, its root and the elements under it, each writing
 * `<state>/<name>`: the one list a page's checks, its size and what it sends back all read. An
 * element no shown element names counts for nothing.
 */
export function pageInputsOf({ root, elements }: PageSpec): PageInput[] {
  const hiddenByKey = new Map<string, boolean>();
  const walk = (key: string, hidden: boolean) => {
    const element = elements[key];
    if (!element) return;
    // A condition other than a literal `true` may hide it, and a repeat may show it no times.
    const mayBeHidden =
      hidden ||
      (element.visible !== undefined && element.visible !== true) ||
      element.repeat !== undefined;
    hiddenByKey.set(key, (hiddenByKey.get(key) ?? false) || mayBeHidden);
    for (const child of childKeysOf(element)) walk(child, mayBeHidden);
  };
  walk(root, false);
  return [...hiddenByKey].flatMap(([key, mayBeHidden]) => {
    const element = elements[key]!;
    if (element.type !== "InputForm") return [];
    const { inputs, state } = element.props;
    return inputs.map(({ name, kind, required = false }) => ({
      path: `${state.$bindState}/${name}`,
      kind,
      required,
      mayBeHidden,
    }));
  });
}

/**
 * What the page's shown inputs wrote, alone, at the same paths: what a public page sends back, as
 * the server reads only those. An input the state lacks is left out.
 */
export function inputStateOf(spec: PageSpec, state: unknown): Record<string, unknown> {
  return writeInputs(spec, ({ path }) => getByPath(state, path));
}

/**
 * What the page's shown inputs send back at their longest, each input `fill` repeated to its kind's
 * most characters: what bounds the request a public page sends.
 */
export function longestInputStateOf(spec: PageSpec, fill: string): Record<string, unknown> {
  return writeInputs(spec, ({ kind }) => fill.repeat(MAX_INPUT_LENGTHS[kind]));
}

function writeInputs(spec: PageSpec, valueOf: (input: PageInput) => unknown) {
  const written = {};
  for (const input of pageInputsOf(spec)) {
    const value = valueOf(input);
    if (value !== undefined) setByPath(written, input.path, value);
  }
  return written;
}
