import type { PageElement, PageSpec } from "@getbroccoli/web-sdk/pages";

import type { PortOf } from "../../processes";

/**
 * Why a page breaks a pattern of the module guide, or null: a list column whose field has no
 * label, a Button saving again what a form beside it saves as you go, or a Tabs with fewer than
 * two tabs. The text names the element and says what to do.
 */
export function pagePatternProblem(spec: PageSpec, portOf: PortOf): string | null {
  const entries = Object.entries(spec.elements);
  const outside = outsideDialogs(spec);
  return (
    firstOf(entries, ([key, element]) => blankColumnProblem(key, element, portOf)) ??
    firstOf(entries, ([key, element]) => secondSaveProblem(key, element, spec, outside)) ??
    firstOf(entries, ([key, element]) => oneTabProblem(key, element))
  );
}

function firstOf<T>(items: readonly T[], problemOf: (item: T) => string | null): string | null {
  for (const item of items) {
    const problem = problemOf(item);
    if (problem) return problem;
  }
  return null;
}

function blankColumnProblem(key: string, element: PageElement, portOf: PortOf): string | null {
  if (element.type !== "RecordList") return null;
  const { recordType, columns, views, optionalColumns } = element.props;
  const described = portOf(recordType)?.fields ?? [];
  const shown = [
    ...columns,
    ...(views ?? []).flatMap((view) => view.columns ?? []),
    ...(optionalColumns ?? []),
  ];
  const blank = shown.find(
    (column) => described.find((field) => field.name === column)?.label.trim() === "",
  );
  return blank === undefined
    ? null
    : `element ${key} shows column ${blank} of ${recordType}, whose label is empty; give the field a label in its record port`;
}

function secondSaveProblem(
  key: string,
  element: PageElement,
  spec: PageSpec,
  outside: ReadonlySet<string>,
): string | null {
  const press = element.on?.press;
  if (element.type !== "Button" || !outside.has(key) || press?.action !== "call") return null;
  const values = Object.keys(press.params.values);
  for (const [formKey, form] of Object.entries(spec.elements)) {
    if (form.type !== "RecordForm" || !outside.has(formKey)) continue;
    if (form.on?.change?.action !== "call" || form.props.save === "on_button") continue;
    const again = values.find((value) => form.props.fields.includes(value));
    if (again !== undefined) {
      return `element ${key} saves ${again} again, which form ${formKey} saves as you go; remove the button, or give the form save "on_button" and its own Save`;
    }
  }
  return null;
}

function oneTabProblem(key: string, element: PageElement): string | null {
  if (element.type !== "Tabs" || element.children.length >= 2) return null;
  const count = element.children.length;
  return `element ${key} has ${count} ${count === 1 ? "tab" : "tabs"}; a Tabs needs two tabs or more, or show its parts without Tabs`;
}

/** The keys of the elements no Dialog holds, however deep. */
function outsideDialogs({ elements }: PageSpec): Set<string> {
  const inside = new Set<string>();
  const visit = (key: string) => {
    if (inside.has(key)) return;
    inside.add(key);
    const { children, slots } = elements[key]!;
    for (const child of [...children, ...Object.values(slots ?? {}).flat()]) visit(child);
  };
  for (const [key, { type }] of Object.entries(elements)) if (type === "Dialog") visit(key);
  return new Set(Object.keys(elements).filter((key) => !inside.has(key)));
}
