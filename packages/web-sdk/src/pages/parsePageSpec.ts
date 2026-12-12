import {
  validateSpec,
  type VisibilityCondition,
  VisibilityConditionStrictSchema,
} from "@json-render/core";
import { z } from "zod";

import {
  APP_COMPONENTS,
  KIND_ACTIONS,
  PAGE_ACTIONS,
  PAGE_CATALOG,
  type PageActionName,
  type PageComponent,
  type PageKind,
  type PagePropsOf,
} from "./pageCatalog";
import { childKeysOf, isServerFilledPath } from "./pageState";
import { tabsProblem } from "./tabsProblem";

/** A page's spec, every element a catalog component with checked props, its children filled. */
export interface PageSpec {
  root: string;
  elements: Record<string, PageElement>;
}

/**
 * One element of a page: a catalog component with its props, the keys of its children and of the
 * elements in its named slots, the action each of its events runs, and when it shows and repeats
 * over the page's state.
 */
export type PageElement = {
  children: string[];
  slots?: Record<string, string[]>;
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
 * components with valid props, children and slots that exist, events bound to the actions its kind
 * of page offers, no computed values or state watchers, and its size.
 */
export function parsePageSpec(input: unknown, { kind }: { kind: PageKind }): PageSpecParse {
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
    const result = parseElement(key, element, kind);
    if (typeof result === "string") return refused(`element ${key} ${result}`);
    parsed[key] = result;
  }
  const spec = { root, elements: parsed };
  const problem =
    missingChild(parsed) ??
    repeatedChild(parsed) ??
    slotProblem(parsed) ??
    nestingProblem(root, parsed) ??
    unboundSaveProblem(parsed) ??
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
    slots: z.record(z.string(), z.array(z.string())).optional(),
    on: z.record(z.string(), z.unknown()).optional(),
    visible: z.unknown().optional(),
    repeat: z.unknown().optional(),
  })
  .strict();

const repeatShape = z.object({ statePath: z.string(), key: z.string().optional() }).strict();

const bindingShape = z.object({ action: z.string(), params: z.unknown().optional() }).strict();

/** The element as parsed, or why it was refused, worded to follow "element <key> ". */
function parseElement(key: string, element: unknown, kind: PageKind): PageElement | string {
  if (isRecord(element) && "watch" in element) return "watches state, which pages do not offer.";
  if (containsComputed(element)) return "computes a value, which pages do not allow.";
  const shape = elementShape.safeParse(element);
  if (!shape.success) return "is not an element with a type and props.";
  const { type, props, children, slots, on, visible, repeat } = shape.data;
  if (!isComponent(type)) return `is a ${type}, which the page catalog does not offer.`;
  if (kind !== "app" && APP_COMPONENTS.includes(type)) {
    return `is a ${type}, which is only for pages in the main layout.`;
  }
  const component = PAGE_CATALOG[type];
  const parsedProps = component.props.safeParse(props);
  if (!parsedProps.success) {
    const path = parsedProps.error.issues[0]?.path.join(".");
    return path ? `has invalid props at ${path}.` : "has invalid props.";
  }
  if (type === "Dialog" && sharesState(parsedProps.data as PagePropsOf<"Dialog">)) {
    return "keeps its open and form states in one place, which neither can share.";
  }
  if (!component.takesChildren && children.length > 0) {
    return `is a ${type}, which takes no children.`;
  }
  const offered = slotsOf(type);
  const unoffered = Object.keys(slots ?? {}).find((slot) => !Object.hasOwn(offered, slot));
  if (unoffered !== undefined) return `fills slot ${unoffered}, which a ${type} does not offer.`;
  const parsedVisible =
    visible === undefined ? undefined : VisibilityConditionStrictSchema.safeParse(visible);
  if (parsedVisible?.success === false) return "has a visibility condition pages cannot read.";
  const parsedRepeat = repeat === undefined ? undefined : repeatShape.safeParse(repeat);
  if (parsedRepeat?.success === false) return "repeats over something other than a state path.";
  const bindings = parseBindings(type, on ?? {}, kind);
  if (typeof bindings === "string") return bindings;
  const pairProblem = formOrCheckProblem(type, parsedProps.data, bindings);
  if (pairProblem) return pairProblem;
  const parsed = {
    type,
    props: parsedProps.data,
    children,
    ...(slots && { slots }),
    ...(on && { on: bindings }),
    ...(parsedVisible && { visible: parsedVisible.data }),
    ...(parsedRepeat && { repeat: parsedRepeat.data }),
  } as PageElement;
  const written = writtenPaths(parsed).find(isServerFilledPath);
  return written ? `writes ${written}, which the server fills.` : parsed;
}

/** Whether a dialog's `open` and `form` states hold one another: putting the form back would set open again, or opening would overwrite the form. */
function sharesState({ open, form }: PagePropsOf<"Dialog">): boolean {
  if (!form) return false;
  const [openPath, formPath] = [`${open.$bindState}/`, `${form.$bindState}/`];
  return openPath.startsWith(formPath) || formPath.startsWith(openPath);
}

/** Each event's action, or why one was refused: an event the component does not give, an action this kind of page does not offer, or invalid params. */
function parseBindings(
  type: PageComponent,
  on: Record<string, unknown>,
  kind: PageKind,
): Record<string, PageActionBinding> | string {
  const bindings: Record<string, PageActionBinding> = {};
  for (const [event, binding] of Object.entries(on)) {
    if (!(PAGE_CATALOG[type].events as readonly string[]).includes(event)) {
      return `handles event ${event}, which a ${type} does not give.`;
    }
    const shape = bindingShape.safeParse(binding);
    if (!shape.success) return "has invalid action params.";
    const { action, params } = shape.data;
    if (!Object.hasOwn(PAGE_ACTIONS, action) || !offersAction(kind, action as PageActionName)) {
      return `runs action ${action}, which pages do not offer.`;
    }
    if (action === "saveField" && (type !== "RecordForm" || event !== "change"))
      return `runs action ${action}, which only a RecordForm's change can run.`;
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

/** Why a form that saves each change through a call holds one field. */
const ONE_FIELD_SAVING = "saves each change, so it holds one field.";

/** Why a saving form or a checked list is refused: a saving form holds one field, and a check names its field. */
function formOrCheckProblem(
  type: PageComponent,
  props: unknown,
  bindings: Record<string, PageActionBinding>,
): string | null {
  if (type === "RecordForm") {
    const { fields, hints, save } = props as PagePropsOf<"RecordForm">;
    const hinted = Object.keys(hints ?? {}).find((name) => !fields.includes(name));
    if (hinted !== undefined) {
      return `gives a hint for ${hinted}, which is not one of its fields.`;
    }
    if (save === "on_button" && bindings.change)
      return 'A RecordForm with save "on_button" saves with its Save button, so it binds save, not change.';
    if (save !== "on_button" && bindings.save)
      return 'A RecordForm binds save only with save "on_button".';
    if (save === "as_you_go" && !bindings.change)
      return 'A RecordForm with save "as_you_go" needs on.change: saveField on an app page, or call for one computed field.';
    return bindings.change?.action === "call" && fields.length > 1 ? ONE_FIELD_SAVING : null;
  }
  if (type !== "RecordList") return null;
  const { checkField, checkState } = props as PagePropsOf<"RecordList">;
  if (checkField) return null;
  if (checkState) return "writes checkState, which needs a checkField.";
  return bindings.check ? "handles event check, which needs a checkField." : null;
}

/** The state paths an element writes: its list selection and check, its form's state, its dialog's state and its state actions' paths. */
function writtenPaths(element: PageElement): string[] {
  const bound =
    element.type === "RecordList"
      ? [element.props.selection?.$bindState, element.props.checkState?.$bindState]
      : element.type === "RecordForm" || element.type === "InputForm"
        ? [element.props.state.$bindState]
        : element.type === "Dialog"
          ? [element.props.open.$bindState, element.props.form?.$bindState]
          : [];
  const actionPaths = Object.values(element.on ?? {}).flatMap(({ params }) =>
    !params || !("statePath" in params)
      ? []
      : [params.statePath, "clearStatePath" in params ? params.clearStatePath : undefined],
  );
  return [...bound, ...actionPaths].filter((path) => path !== undefined);
}

/** Whether this kind of page offers the action: its own actions and the state actions every page offers. */
function offersAction(kind: PageKind, action: PageActionName): boolean {
  return Object.entries(KIND_ACTIONS).every(
    ([owner, actions]) => owner === kind || !actions.includes(action),
  );
}

function missingChild(elements: Record<string, PageElement>): string | null {
  for (const [key, element] of Object.entries(elements)) {
    const missing = childKeysOf(element).find((child) => !Object.hasOwn(elements, child));
    if (missing !== undefined) {
      return `element ${key} names child ${missing}, which the page does not have.`;
    }
  }
  return null;
}

/** The first parent naming one child twice: json-render keys a parent's rendered children by element key. */
function repeatedChild(elements: Record<string, PageElement>): string | null {
  for (const [key, element] of Object.entries(elements)) {
    const children = childKeysOf(element);
    const repeated = children.find((child, index) => children.indexOf(child) !== index);
    if (repeated !== undefined) return `element ${key} names child ${repeated} more than once.`;
  }
  return null;
}

/** The first slot child of a type its slot does not take, as the catalog names them. */
function slotProblem(elements: Record<string, PageElement>): string | null {
  for (const [key, { type, slots }] of Object.entries(elements)) {
    for (const [slot, keys] of Object.entries(slots ?? {})) {
      const takes = slotsOf(type)[slot];
      const wrong = takes && keys.find((child) => !takes.includes(elements[child]!.type));
      if (wrong)
        return `element ${key} puts ${wrong} in slot ${slot}, which takes only ${takes.join(", ")}.`;
    }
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
    for (const child of childKeysOf(elements[key]!)) {
      const problem = walk(child, [...path, key]);
      if (problem) return problem;
    }
    return null;
  };
  return walk(root, []);
}

/** The first RecordForm outside a Dialog that saves with a button and binds no save: its Save would do nothing. */
function unboundSaveProblem(elements: Record<string, PageElement>): string | null {
  const inDialogs = new Set(
    Object.values(elements).flatMap((element) =>
      element.type === "Dialog" ? childKeysOf(element) : [],
    ),
  );
  for (const [key, element] of Object.entries(elements)) {
    if (
      element.type === "RecordForm" &&
      element.props.save === "on_button" &&
      !element.on?.save &&
      !inDialogs.has(key)
    ) {
      return `element ${key} is a RecordForm with save "on_button", which binds save to call.`;
    }
  }
  return null;
}

/** json-render's own structural check, for any rule of its own the checks above do not repeat. */
function structuralProblem(spec: PageSpec): string | null {
  const tabsIssue = tabsProblem(spec.elements);
  if (tabsIssue) return tabsIssue;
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

/** A component's slots by name, each with the components it takes, or null for any. */
function slotsOf(type: PageComponent): Record<string, readonly string[] | null> {
  const component = PAGE_CATALOG[type];
  return "slots" in component ? component.slots : {};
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
