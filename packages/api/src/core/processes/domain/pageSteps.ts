import type { PageStepAfter, PageStepDeclaration } from "@broccoli/sdk/processes";
import type { PageSpec } from "@broccoli/web-sdk/pages";

import { stepsOnCycle } from "./processDefinition";

/** A page step as startup checked it: its page, the step each result leads to, and the values it returns. */
export interface CheckedPageStep {
  key: string;
  page: { title: string; spec: PageSpec };
  /** By result code, the step it leads to; null for a result that ends the run. Its keys are the step's results. */
  next: Readonly<Record<string, string | null>>;
  /** By value name, the state path a list's selection writes and the record type whose id it holds. */
  values: Readonly<Record<string, { path: string; recordType: string }>>;
}

/**
 * Why a manual process's steps could not run one page at a time, worded to follow "process <key> ":
 * a repeated key, a step that is not a page step (a loop of them first), a step following a step or
 * result the process does not have, or a result two steps follow. Null when none.
 */
export function stepGraphProblem(steps: readonly PageStepDeclaration[]): string | null {
  // Declarations are code typed to page steps; a step of another kind can still reach startup.
  const declared: readonly { key: string; kind: string; after?: readonly PageStepAfter[] }[] =
    steps;
  const repeated = declared.find(
    ({ key }, index) => declared.findIndex((s) => s.key === key) < index,
  );
  if (repeated) return `has two steps keyed ${repeated.key}`;
  const others = declared.filter(({ kind }) => kind !== "page");
  const loop = stepsOnCycle(others.map(({ key, after }) => ({ key, after: entriesOf(after) })));
  if (loop.length > 0) return `steps ${loop.join(", ")} loop without a page step`;
  const [other] = others;
  if (other)
    return `step ${other.key} is a ${other.kind} step, but a manual process has page steps only`;
  return followProblem(steps) ?? ambiguousResult(steps);
}

/**
 * The steps with the step each result leads to and the values they return, or why a step's page
 * gives a result the step does not offer or a value no list on it selects into.
 */
export function checkedPageSteps(
  steps: readonly PageStepDeclaration[],
  pages: ReadonlyMap<string, CheckedPageStep["page"]>,
): CheckedPageStep[] | string {
  const checked: CheckedPageStep[] = [];
  for (const step of steps) {
    const page = pages.get(step.page)!;
    const results = step.results ?? [];
    const given = resultsGiven(page.spec).find(({ code }) => !results.includes(code));
    if (given) {
      return `step ${step.key} shows page ${step.page}, whose element ${given.element} gives result ${given.code}, which the step does not offer`;
    }
    const selections = selectionsOf(page.spec);
    const values: Record<string, { path: string; recordType: string }> = {};
    for (const [name, path] of Object.entries(step.values ?? {})) {
      const [recordType, otherType] = selections.get(path) ?? [];
      if (!recordType) {
        return `step ${step.key} returns value ${name} from ${path}, which no list on page ${step.page} selects into`;
      }
      if (otherType) {
        return `step ${step.key} returns value ${name} from ${path}, which lists of both ${recordType} and ${otherType} select into`;
      }
      values[name] = { path, recordType };
    }
    const next = Object.fromEntries(
      results.map((result) => [result, followersOf(steps, step.key, result)[0]?.key ?? null]),
    );
    checked.push({ key: step.key, page, next, values });
  }
  return checked;
}

function followProblem(steps: readonly PageStepDeclaration[]): string | null {
  for (const { key, after } of steps) {
    for (const { step, when } of entriesOf(after)) {
      const followed = steps.find((each) => each.key === step);
      if (!followed) return `step ${key} follows step ${step}, which the process does not have`;
      if (when && !followed.results?.includes(when.result)) {
        return `step ${key} follows result ${when.result} of step ${step}, which that step does not offer`;
      }
    }
  }
  return null;
}

function ambiguousResult(steps: readonly PageStepDeclaration[]): string | null {
  for (const { key, results = [] } of steps) {
    for (const result of results) {
      const [first, second] = followersOf(steps, key, result);
      if (second) {
        return `step ${key} offers result ${result}, which leads to both steps ${first!.key} and ${second.key}`;
      }
    }
  }
  return null;
}

/** The steps that follow a step's result, in declared order. */
function followersOf(
  steps: readonly PageStepDeclaration[],
  key: string,
  result: string,
): PageStepDeclaration[] {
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

/** The record types whose ids a page's shown list selections write, by state path, in element order. */
function selectionsOf(spec: PageSpec): Map<string, string[]> {
  const shown = shownKeys(spec);
  const typesByPath = new Map<string, string[]>();
  for (const [key, element] of Object.entries(spec.elements)) {
    if (!shown.has(key)) continue;
    if (element.type !== "RecordList" || !element.props.selection) continue;
    const path = element.props.selection.$bindState;
    const types = typesByPath.get(path) ?? [];
    if (!types.includes(element.props.recordType)) {
      typesByPath.set(path, [...types, element.props.recordType]);
    }
  }
  return typesByPath;
}

/** The keys of the elements a page shows: its root and, through their children, those under it. */
function shownKeys({ root, elements }: PageSpec): Set<string> {
  const shown = new Set<string>();
  const pending = [root];
  while (pending.length > 0) {
    const key = pending.pop()!;
    if (shown.has(key)) continue;
    shown.add(key);
    pending.push(...(elements[key]?.children ?? []));
  }
  return shown;
}
