import { getByPath, setByPath } from "@json-render/core";

import { type InputKind, MAX_INPUT_LENGTHS } from "./inputForm";
import type { PageSpec } from "./parsePageSpec";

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

/**
 * What the page's input forms wrote, alone, at the same paths: what a public page sends back, as
 * the server reads only those. An input the state lacks is left out.
 */
export function inputStateOf(spec: PageSpec, state: unknown): Record<string, unknown> {
  return writeInputs(spec, (path) => getByPath(state, path));
}

/**
 * What the page's input forms send back at their longest, each input `fill` repeated to its
 * kind's most characters: what bounds the request a public page sends.
 */
export function longestInputStateOf(spec: PageSpec, fill: string): Record<string, unknown> {
  return writeInputs(spec, (_path, kind) => fill.repeat(MAX_INPUT_LENGTHS[kind]));
}

function writeInputs(
  spec: PageSpec,
  valueAt: (path: string, kind: InputKind) => unknown,
): Record<string, unknown> {
  const written = {};
  for (const element of Object.values(spec.elements)) {
    if (element.type !== "InputForm") continue;
    for (const { name, kind } of element.props.inputs) {
      const path = `${element.props.state.$bindState}/${name}`;
      const value = valueAt(path, kind);
      if (value !== undefined) setByPath(written, path, value);
    }
  }
  return written;
}
