import type {
  ActionStepDeclaration,
  AssigneeRule,
  PageStepAfter,
  ProcessDeclaration,
} from "@getbroccoli/sdk/processes";
import { type InputKind, pageInputsOf, type PageSpec } from "@getbroccoli/web-sdk/pages";

import type { PortOf } from "./pageRecordChecks";
import { stepsOnCycle } from "./processDefinition";

/** A step of a manual process as startup checked it: a page step or an action step. */
export type CheckedStep = CheckedPageStep | CheckedActionStep;

/** A page step as startup checked it: its page, the step each result leads to, and the values it returns. */
export interface CheckedPageStep {
  key: string;
  page: { title: string; spec: PageSpec };
  /** By result code, the step it leads to; null for a result that ends the run. Its keys are the step's results. */
  next: Readonly<Record<string, string | null>>;
  /**
   * By value name, the state path a list's selection or a form's field writes and the record type
   * whose id it holds; `selected` for a list's, which the person must be able to read, and `form`
   * for a form's.
   */
  values: Readonly<Record<string, CheckedValue>>;
  /** Who gets its page as a task; null for the person running the run. */
  assignee: AssigneeRule | null;
}

/** By step key, the values each page step returns, as a process version pins them. */
export type ValueBindings = Readonly<Record<string, CheckedPageStep["values"]>>;

/** The process's page values, by step key. */
export function bindingsOf(steps: readonly CheckedStep[]): ValueBindings {
  return Object.fromEntries(
    steps.flatMap((step) => ("page" in step ? [[step.key, step.values]] : [])),
  );
}

export interface CheckedValue {
  path: string;
  /** The record type whose id it holds; null for a form's input, which holds text. */
  recordType: string | null;
  selected?: boolean;
  /** Filled by a form's field, which holds nothing until the form loads. */
  form?: boolean;
  /** A form's Markdown field, whose value is text rather than a record id. */
  markdown?: true;
  /** Filled by a form's input, of this kind, which a person must fill when it is required. */
  input?: { kind: InputKind; required: boolean };
}

/** An action step as startup checked it: its action with params as declared, and the step after it. */
export interface CheckedActionStep {
  key: string;
  action: ActionStepDeclaration["action"];
  /** The step it leads to; null when the run ends after it. */
  next: string | null;
}

type DeclaredStep = ProcessDeclaration["steps"][number];

/**
 * Why a process's steps could not run one page at a time, worded to follow "process <key> ":
 * a repeated key, a loop of action steps, a step that is neither a page nor an action step, a
 * manual process's first step that is not a page step, a step following a step or result the
 * process does not have, or a result or action two steps follow. Null when none.
 */
export function stepGraphProblem(
  steps: readonly DeclaredStep[],
  triggerKind: ProcessDeclaration["trigger"]["kind"],
): string | null {
  // Declarations are code typed to page and action steps; a step of another kind can still reach startup.
  const declared: readonly { key: string; kind: string; after?: readonly PageStepAfter[] }[] =
    steps;
  const repeated = declared.find(
    ({ key }, index) => declared.findIndex((s) => s.key === key) < index,
  );
  if (repeated) return `has two steps keyed ${repeated.key}`;
  const others = declared.filter(({ kind }) => kind !== "page");
  const loop = stepsOnCycle(others.map(({ key, after }) => ({ key, after: entriesOf(after) })));
  if (loop.length > 0) return `steps ${loop.join(", ")} loop without a page step`;
  const other = others.find(({ kind }) => kind !== "action");
  if (other) {
    return `step ${other.key} is a ${other.kind} step, but a process has page and action steps only`;
  }
  const [first] = declared;
  // A person opens a manual process on its first page; an event's run may act before any page.
  if (triggerKind === "manual" && first && first.kind !== "page") {
    return `step ${first.key} is an action step, but a process opens on a page step`;
  }
  return followProblem(steps) ?? ambiguousFollower(steps) ?? resultlessTaskPage(steps);
}

/**
 * The steps with the step each result or action leads to and the values page steps return, or why
 * a step's page gives a result the step does not offer or a value no list or form on it fills.
 */
export function checkedSteps(
  steps: readonly DeclaredStep[],
  pages: ReadonlyMap<string, CheckedPageStep["page"]>,
  portOf: PortOf,
): CheckedStep[] | string {
  const tasked = taskedKeys(steps);
  const checked: CheckedStep[] = [];
  for (const step of steps) {
    if (step.kind === "action") {
      checked.push({ key: step.key, action: step.action, next: nextOf(steps, step.key, null) });
      continue;
    }
    const page = pages.get(step.page)!;
    const results = step.results ?? [];
    const given = resultsGiven(page.spec).find(({ code }) => !results.includes(code));
    if (given) {
      return `step ${step.key} shows page ${step.page}, whose element ${given.element} gives result ${given.code}, which the step does not offer`;
    }
    if (tasked.has(step.key) && resultsGiven(page.spec).length === 0) {
      return `step ${step.key}'s page gives none of its results, which its task needs to be done`;
    }
    const inputs = inputProblem(page.spec);
    if (inputs) return `step ${step.key} shows page ${step.page}, ${inputs}`;
    const filled = pathsFilled(page.spec, portOf);
    // Entries, not assignments, so a value named `__proto__` stays an own property.
    const values: [string, CheckedValue][] = [];
    for (const [name, path] of Object.entries(step.values ?? {})) {
      const [value, other] = filled.get(path) ?? [];
      if (!value) {
        return `step ${step.key} returns value ${name} from ${path}, which no list or form on page ${step.page} fills`;
      }
      if (other) {
        return `step ${step.key} returns value ${name} from ${path}, which ${value.input || other.input ? "two elements fill" : `lists of both ${value.recordType} and ${other.recordType} select into`}`;
      }
      values.push([name, { path, ...value }]);
    }
    const next = Object.fromEntries(
      results.map((result) => [result, nextOf(steps, step.key, result)]),
    );
    checked.push({
      key: step.key,
      page,
      next,
      values: Object.fromEntries(values),
      assignee: step.assignee ?? null,
    });
  }
  return checked;
}

/** Whether the step is an action step. */
export function isActionStep(step: CheckedStep): step is CheckedActionStep {
  return "action" in step;
}

/** The key of the first step following a step's result, or the action step, in declared order. */
function nextOf(steps: readonly DeclaredStep[], key: string, result: string | null): string | null {
  return followersOf(steps, key, result)[0]?.key ?? null;
}

function followProblem(steps: readonly DeclaredStep[]): string | null {
  for (const { key, after } of steps) {
    for (const { step, when } of entriesOf(after)) {
      const followed = steps.find((each) => each.key === step);
      if (!followed) return `step ${key} follows step ${step}, which the process does not have`;
      const results = followed.kind === "page" ? (followed.results ?? []) : [];
      if (when && !results.includes(when.result)) {
        return `step ${key} follows result ${when.result} of step ${step}, which that step does not offer`;
      }
    }
  }
  return null;
}

function ambiguousFollower(steps: readonly DeclaredStep[]): string | null {
  for (const step of steps) {
    if (step.kind === "action") {
      const [first, second] = followersOf(steps, step.key, null);
      if (second) return `step ${step.key} leads to both steps ${first!.key} and ${second.key}`;
      continue;
    }
    for (const result of step.results ?? []) {
      const [first, second] = followersOf(steps, step.key, result);
      if (second) {
        return `step ${step.key} offers result ${result}, which leads to both steps ${first!.key} and ${second.key}`;
      }
    }
  }
  return null;
}

/** A page without results that becomes a task, its own assignee's or the starter's after one: nothing could mark it done. */
function resultlessTaskPage(steps: readonly DeclaredStep[]): string | null {
  const tasked = taskedKeys(steps);
  const stuck = steps.find(
    (step) => step.kind === "page" && tasked.has(step.key) && (step.results ?? []).length === 0,
  );
  return stuck ? `step ${stuck.key} has no result, which its task needs to be done` : null;
}

/** The pages that become tasks: assigned ones, and those after them, which go back to the starter as tasks. */
function taskedKeys(steps: readonly DeclaredStep[]): Set<string> {
  const tasked = new Set(
    steps.filter((step) => step.kind === "page" && step.assignee).map(({ key }) => key),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const { key, after } of steps) {
      if (!tasked.has(key) && entriesOf(after).some(({ step }) => tasked.has(step))) {
        tasked.add(key);
        grew = true;
      }
    }
  }
  return tasked;
}

/** The steps that follow a step's result, or an action step when `result` is null, in declared order. */
function followersOf(
  steps: readonly DeclaredStep[],
  key: string,
  result: string | null,
): DeclaredStep[] {
  return steps.filter(({ after }) =>
    entriesOf(after).some(({ step, when }) => step === key && (!when || when.result === result)),
  );
}

function entriesOf(
  after: readonly PageStepAfter[] = [],
): { step: string; when?: { result: string } }[] {
  return after.map((entry) => (typeof entry === "string" ? { step: entry } : entry));
}

/** Each result code a page's events give, with the element giving it. */
function resultsGiven(spec: PageSpec): { element: string; code: string }[] {
  return Object.entries(spec.elements).flatMap(([element, { on = {} }]) =>
    Object.values(on).flatMap((binding) =>
      binding.action === "result" ? [{ element, code: binding.params.code }] : [],
    ),
  );
}

/**
 * What a page's shown list selections, form fields and inputs write, by state path: the record
 * type whose id they hold, a person's or nothing for a form's field, none for an input.
 */
function pathsFilled(spec: PageSpec, portOf: PortOf): Map<string, Omit<CheckedValue, "path">[]> {
  const shown = shownKeys(spec);
  const filled = new Map<string, Omit<CheckedValue, "path">[]>();
  const add = (path: string, value: Omit<CheckedValue, "path">) => {
    const values = filled.get(path) ?? [];
    const same = value.input
      ? undefined
      : values.find((each) => !each.input && each.recordType === value.recordType);
    // A list's selection keeps its read check, whichever element fills the path first.
    if (same) {
      same.selected ||= value.selected;
      same.form ||= value.form;
    } else filled.set(path, [...values, { ...value }]);
  };
  for (const [key, element] of Object.entries(spec.elements)) {
    if (!shown.has(key)) continue;
    if (element.type === "RecordList" && element.props.selection) {
      add(element.props.selection.$bindState, {
        recordType: element.props.recordType,
        selected: true,
      });
    }
    if (element.type === "RecordForm") {
      const { fields, state, recordType } = element.props;
      for (const field of fields) {
        const kind = portOf(recordType)?.fields.find((each) => each.name === field)?.kind;
        add(
          `${state.$bindState}/${field}`,
          kind === "markdown"
            ? { recordType: null, form: true, markdown: true }
            : { recordType: PERSON_RECORD_TYPE, form: true },
        );
      }
    }
  }
  for (const { path, kind, required } of pageInputsOf(spec)) {
    add(path, { recordType: null, input: { kind, required } });
  }
  return filled;
}

/**
 * Why the page's shown inputs cannot hold, worded to follow "page <id>, ": two writing one path,
 * one inside another's, or a required one a condition may hide, which the page could then never
 * send. Null when none.
 */
function inputProblem(spec: PageSpec): string | null {
  const inputs = pageInputsOf(spec);
  const paths = inputs.map(({ path }) => path);
  const repeated = paths.find((path, index) => paths.indexOf(path) !== index);
  if (repeated) return `whose two inputs write ${repeated}`;
  for (const outer of paths) {
    const inner = paths.find((path) => path.startsWith(`${outer}/`));
    if (inner) return `whose input at ${inner} lies inside the input at ${outer}`;
  }
  const hidden = inputs.find(({ required, mayBeHidden }) => required && mayBeHidden);
  return hidden ? `whose required input at ${hidden.path} may be hidden` : null;
}

/** The record type a form's person field holds the id of. */
export const PERSON_RECORD_TYPE = "employee";

/** The keys of the elements a page shows: its root and, through their children and slots, those under it. */
function shownKeys({ root, elements }: PageSpec): Set<string> {
  const shown = new Set<string>();
  const pending = [root];
  while (pending.length > 0) {
    const key = pending.pop()!;
    if (shown.has(key)) continue;
    shown.add(key);
    const { children = [], slots = {} } = elements[key] ?? {};
    pending.push(...children, ...Object.values(slots).flat());
  }
  return shown;
}
