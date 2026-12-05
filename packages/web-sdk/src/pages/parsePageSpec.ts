import {
  validateSpec,
  type VisibilityCondition,
  VisibilityConditionStrictSchema,
} from "@json-render/core";
import { z } from "zod";

import {
  PAGE_ACTIONS,
  PAGE_CATALOG,
  type PageActionName,
  type PageComponent,
  type PagePropsOf,
} from "./pageCatalog";
import { isServerFilledPath } from "./pageState";

/** A page's spec, every element a catalog component with checked props, its children filled. */
export interface PageSpec {
  root: string;
  elements: Record<string, PageElement>;
}

/**
 * One element of a page: a catalog component with its props, the keys of its children, the action
 * each of its events runs, and when it shows and repeats over the page's state.
 */
export type PageElement = {
  children: string[];
  on?: Record<string, PageActionBinding>;
  visible?: VisibilityCondition;
  repeat?: { statePath: string; key?: string };
} & {
  [Component in PageComponent]: { type: Component; props: PagePropsOf<Component> };
}[PageComponent];

/** An action an event runs, with its params, which only an action whose params are optional may leave out. */
export type PageActionBinding = {
  [Action in PageActionName]: undefined extends PageActionParams<Action>
    ? { action: Action; params?: PageActionParams<Action> }
    : { action: Action; params: PageActionParams<Action> };
}[PageActionName];

type PageActionParams<Action extends PageActionName> = z.infer<(typeof PAGE_ACTIONS)[Action]>;

/** A parsed page, or the first problem that keeps it from rendering. */
export type PageSpecParse = { spec: PageSpec; problem: null } | { spec: null; problem: string };

/** Most elements a page may hold, to keep pages small. */
const MAX_ELEMENTS = 100;

/** Most levels of elements from the root down, the root being the first, to keep pages small. */
const MAX_DEPTH = 8;

/**
 * Reads a page's spec (json-render's flat spec over the page catalog) and checks it renders: known
 * components with valid props, children that exist, events bound to the actions pages offer, no
 * computed values or state watchers, and its size.
 */
export function parsePageSpec(input: unknown): PageSpecParse {
  const shape = specShape.safeParse(input);
  if (!shape.success) return refused("is not a page spec with root and elements.");
  const { root, elements } = shape.data;
  if (Object.keys(elements).length > MAX_ELEMENTS) {
    return refused(`has more than ${MAX_ELEMENTS} elements.`);
  }
  if (!Object.hasOwn(elements, root)) {
    return refused(`root names element ${root}, which the page does not have.`);
  }
  const parsed: Record<string, PageElement> = {};
  for (const [key, element] of Object.entries(elements)) {
    const result = parseElement(key, element);
    if (typeof result === "string") return refused(`element ${key} ${result}`);
    parsed[key] = result;
  }
  const spec = { root, elements: parsed };
  const problem =
    missingChild(parsed) ??
    repeatedChild(parsed) ??
    nestingProblem(root, parsed) ??
    structuralProblem(spec);
  return problem ? refused(problem) : { spec, problem: null };
}

const specShape = z.object({
  root: z.string(),
  elements: z.record(z.string(), z.unknown()),
});

const elementShape = z
  .object({
    type: z.string(),
    props: z.unknown(),
    children: z.array(z.string()).default([]),
    on: z.record(z.string(), z.unknown()).optional(),
    visible: z.unknown().optional(),
    repeat: z.unknown().optional(),
  })
  .strict();

const repeatShape = z.object({ statePath: z.string(), key: z.string().optional() }).strict();

const bindingShape = z.object({ action: z.string(), params: z.unknown().optional() }).strict();

/** The element as parsed, or why it was refused, worded to follow "element <key> ". */
function parseElement(key: string, element: unknown): PageElement | string {
  if (isRecord(element) && "watch" in element) return "watches state, which pages do not offer.";
  if (containsComputed(element)) return "computes a value, which pages do not allow.";
  const shape = elementShape.safeParse(element);
  if (!shape.success) return "is not an element with a type and props.";
  const { type, props, children, on, visible, repeat } = shape.data;
  if (!isComponent(type)) return `is a ${type}, which the page catalog does not offer.`;
  const component = PAGE_CATALOG[type];
  const parsedProps = component.props.safeParse(props);
  if (!parsedProps.success) {
    const path = firstIssuePath(parsedProps.error.issues);
    return path ? `has invalid props at ${path}.` : "has invalid props.";
  }
  if (!component.takesChildren && children.length > 0) {
    return `is a ${type}, which takes no children.`;
  }
  const parsedVisible =
    visible === undefined ? undefined : VisibilityConditionStrictSchema.safeParse(visible);
  if (parsedVisible?.success === false) return "has a visibility condition pages cannot read.";
  const parsedRepeat = repeat === undefined ? undefined : repeatShape.safeParse(repeat);
  if (parsedRepeat?.success === false) return "repeats over something other than a state path.";
  const bindings = parseBindings(type, on ?? {});
  if (typeof bindings === "string") return bindings;
  const parsed = {
    type,
    props: parsedProps.data,
    children,
    ...(on && { on: bindings }),
    ...(parsedVisible && { visible: parsedVisible.data }),
    ...(parsedRepeat && { repeat: parsedRepeat.data }),
  } as PageElement;
  const written = writtenPaths(parsed).find(isServerFilledPath);
  return written ? `writes ${written}, which the server fills.` : parsed;
}

/** Each event's action, or why one was refused: an event the component does not give, an action pages do not offer, or invalid params. */
function parseBindings(
  type: PageComponent,
  on: Record<string, unknown>,
): Record<string, PageActionBinding> | string {
  const bindings: Record<string, PageActionBinding> = {};
  for (const [event, binding] of Object.entries(on)) {
    if (!(PAGE_CATALOG[type].events as readonly string[]).includes(event)) {
      return `handles event ${event}, which a ${type} does not give.`;
    }
    const shape = bindingShape.safeParse(binding);
    if (!shape.success) return "has invalid action params.";
    const { action, params } = shape.data;
    if (!Object.hasOwn(PAGE_ACTIONS, action)) {
      return `runs action ${action}, which pages do not offer.`;
    }
    const parsedParams = PAGE_ACTIONS[action as PageActionName].safeParse(params);
    if (!parsedParams.success) {
      const path = parsedParams.error.issues[0]?.path.join(".");
      return path
        ? `has invalid action params at on.${event}.params.${path}.`
        : "has invalid action params.";
    }
    bindings[event] = {
      action,
      ...(params !== undefined && { params: parsedParams.data }),
    } as PageActionBinding;
  }
  return bindings;
}

/** The state paths an element writes: its list selection, its form's state and its state actions' paths. */
function writtenPaths(element: PageElement): string[] {
  const selection =
    element.type === "RecordList"
      ? element.props.selection?.$bindState
      : element.type === "RecordForm"
        ? element.props.state.$bindState
        : undefined;
  const actionPaths = Object.values(element.on ?? {}).flatMap(({ action, params }) =>
    action === "result" || !params
      ? []
      : [params.statePath, "clearStatePath" in params ? params.clearStatePath : undefined],
  );
  return [selection, ...actionPaths].filter((path) => path !== undefined);
}

function missingChild(elements: Record<string, PageElement>): string | null {
  for (const [key, { children }] of Object.entries(elements)) {
    const missing = children.find((child) => !Object.hasOwn(elements, child));
    if (missing !== undefined) {
      return `element ${key} names child ${missing}, which the page does not have.`;
    }
  }
  return null;
}

/** The first parent naming one child twice: json-render keys a parent's rendered children by element key. */
function repeatedChild(elements: Record<string, PageElement>): string | null {
  for (const [key, { children }] of Object.entries(elements)) {
    const repeated = children.find((child, index) => children.indexOf(child) !== index);
    if (repeated !== undefined) return `element ${key} names child ${repeated} more than once.`;
  }
  return null;
}

/**
 * Why the elements under the root nest too deep, in a cycle, or show more than the element limit,
 * a child shared by two parents showing twice; null when none. The count stops the walk early.
 */
function nestingProblem(root: string, elements: Record<string, PageElement>): string | null {
  let shown = 0;
  const walk = (key: string, path: readonly string[]): string | null => {
    if (path.includes(key)) return `element ${key} contains itself.`;
    if (path.length === MAX_DEPTH) return `nests elements more than ${MAX_DEPTH} deep.`;
    if (++shown > MAX_ELEMENTS) return `shows more than ${MAX_ELEMENTS} elements.`;
    for (const child of elements[key]!.children) {
      const problem = walk(child, [...path, key]);
      if (problem) return problem;
    }
    return null;
  };
  return walk(root, []);
}

/** json-render's own structural check, for any rule of its own the checks above do not repeat. */
function structuralProblem(spec: PageSpec): string | null {
  const issue = validateSpec(spec).issues.find(({ severity }) => severity === "error");
  if (!issue) return null;
  const where = issue.elementKey === undefined ? "" : `element ${issue.elementKey} `;
  return `${where}fails a structural check: ${issue.message}`;
}

function containsComputed(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsComputed);
  if (!isRecord(value)) return false;
  return "$computed" in value || Object.values(value).some(containsComputed);
}

function isComponent(type: string): type is PageComponent {
  return Object.hasOwn(PAGE_CATALOG, type);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function refused(problem: string): PageSpecParse {
  return { spec: null, problem };
}

/**
 * The first issue's path; for props in none of a component's shapes, its path in the shape they
 * came closest to, with the fewest issues, so a record form missing its fields says so.
 */
function firstIssuePath(issues: readonly z.core.$ZodIssue[]): string {
  const [issue] = issues;
  if (!issue) return "";
  if (issue.code !== "invalid_union" || issue.errors.length === 0) return issue.path.join(".");
  const closest = issue.errors.reduce((best, each) => (each.length < best.length ? each : best));
  return [...issue.path, firstIssuePath(closest)].filter(Boolean).join(".");
}
