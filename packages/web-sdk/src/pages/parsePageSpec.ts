import { validateSpec } from "@json-render/core";
import { z } from "zod";

import { PAGE_CATALOG, type PageComponent, type RecordListProps } from "./pageCatalog";

/** A page's spec, every element a catalog component with checked props, its children filled. */
export interface PageSpec {
  root: string;
  elements: Record<string, PageElement>;
}

/** One element of a page: a catalog component with its props and the keys of its children. */
export type PageElement = { children: string[] } & (
  | { type: "Page"; props: { title: string } }
  | { type: "Section"; props: { title?: string } }
  | { type: "Text"; props: { text: string } }
  | { type: "RecordList"; props: RecordListProps }
);

/** A parsed page, or the first problem that keeps it from rendering. */
export type PageSpecParse = { spec: PageSpec; problem: null } | { spec: null; problem: string };

/** Most elements a page may hold, to keep pages small. */
const MAX_ELEMENTS = 100;

/** Most levels of elements from the root down, the root being the first, to keep pages small. */
const MAX_DEPTH = 8;

/**
 * Reads a page's spec (json-render's flat spec over the page catalog) and checks it renders: known
 * components with valid props, children that exist, no actions or computed values, and its size.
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
  })
  .strict();

/** The element as parsed, or why it was refused, worded to follow "element <key> ". */
function parseElement(key: string, element: unknown): PageElement | string {
  if (isRecord(element) && ("on" in element || "watch" in element)) {
    return "has an action, which pages do not offer yet.";
  }
  // Pages hold no state, so a repeat or a condition would never show.
  if (isRecord(element) && "repeat" in element) return "repeats, which pages do not offer yet.";
  if (isRecord(element) && "visible" in element) {
    return "shows on a condition, which pages do not offer yet.";
  }
  if (containsComputed(element)) return "computes a value, which pages do not allow.";
  const shape = elementShape.safeParse(element);
  if (!shape.success) return "is not an element with a type and props.";
  const { type, props, children } = shape.data;
  if (!isComponent(type)) return `is a ${type}, which the page catalog does not offer.`;
  const component = PAGE_CATALOG[type];
  const parsedProps = component.props.safeParse(props);
  if (!parsedProps.success) {
    const path = parsedProps.error.issues[0]?.path.join(".");
    return path ? `has invalid props at ${path}.` : "has invalid props.";
  }
  if (!component.takesChildren && children.length > 0) {
    return `is a ${type}, which takes no children.`;
  }
  return { ...shape.data, props: parsedProps.data } as PageElement;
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
