import { satisfies } from "semver";
import type { FieldKind } from "@getbroccoli/sdk/records";
import {
  CREATED_BY_FIELD,
  PAGE_CATALOG_VERSION,
  type PageElement,
  type PageKind,
  type PageSpec,
  parsePageSpec,
  type RecordListProps,
} from "@getbroccoli/web-sdk/pages";

import { MAX_RECORD_PORT_FIELDS } from "../../records";
import { listQueryProblem } from "./listQueryProblem";
import type { CanonicalId, PortOf, RecordCapabilityOn, TakesCustomField } from "./pageRecordChecks";
import { saveFieldProblem } from "./saveFieldProblem";
import { stateFieldProblem } from "./stateFieldProblem";

export const UNREACHED = "which has no record port in the module or a module it depends on";

/**
 * The page's spec as parsed for its kind, or why it was refused: a catalog range this build does
 * not satisfy, a spec the catalog refuses, a process page's list picking a field, or records it
 * cannot read through a port its module reaches.
 */
export function checkPageSpec(
  { catalog, spec }: { catalog: string; spec: unknown },
  kind: PageKind,
  portOf: PortOf,
  canonicalId: CanonicalId,
  capabilityOn: RecordCapabilityOn,
  takesCustomField: TakesCustomField,
): PageSpec | string {
  if (!satisfies(PAGE_CATALOG_VERSION, catalog)) {
    return `needs page catalog ${catalog}, but this build has ${PAGE_CATALOG_VERSION}`;
  }
  const parsed = parsePageSpec(spec, { kind });
  // The parser's problems end with a full stop, which the module's diagnostic adds again.
  if (!parsed.spec) return parsed.problem.replace(/\.$/, "");
  const titleField = titleFieldOf(parsed.spec);
  for (const [key, element] of Object.entries(parsed.spec.elements)) {
    // A process step reads a picked record by its id.
    if (kind === "process" && element.type === "RecordList" && element.props.selectionField) {
      return `element ${key} picks field ${element.props.selectionField}, which only an app page's list may pick`;
    }
    const reason = recordReadProblem(
      element,
      kind,
      portOf,
      canonicalId,
      capabilityOn,
      takesCustomField,
      titleField,
    );
    if (reason) return `element ${key} ${reason}`;
    const saveReason = saveFieldProblem(element, portOf);
    if (saveReason) return `element ${key} ${saveReason}`;
  }
  return parsed.spec;
}

/** The field the page shows as its title, which a form takes as text and shows as the title instead. */
function titleFieldOf(spec: PageSpec): string | undefined {
  for (const element of Object.values(spec.elements)) {
    if (element.type === "Page") return element.props.titleField;
  }
  return undefined;
}

/** Why an element reading records cannot read them through a port the module reaches; null when none. */
function recordReadProblem(
  element: PageElement,
  kind: PageKind,
  portOf: PortOf,
  canonicalId: CanonicalId,
  capabilityOn: RecordCapabilityOn,
  takesCustomField: TakesCustomField,
  titleField: string | undefined,
): string | null {
  switch (element.type) {
    case "RecordList":
      return recordListProblem(element.props, portOf, canonicalId);
    case "RecordDetail":
    case "Field":
      return shownFieldsProblem(element, portOf, takesCustomField);
    case "RecordForm":
      return recordFormProblem(element, kind, portOf, takesCustomField, titleField);
    case "Button":
      return buttonProblem(element.props, portOf);
    case "Status":
    case "Markdown": {
      const { recordType, field } = element.props;
      return kindedFieldProblem(recordType, [field], SHOWN_FIELD_KINDS[element.type], portOf);
    }
    case "Progress": {
      const { recordType, done, total } = element.props;
      return kindedFieldProblem(recordType, [done, total], SHOWN_FIELD_KINDS.Progress, portOf);
    }
    case "Attachments":
    case "Labels":
    case "RecordColour": {
      const { recordType } = element.props;
      if (!portOf(recordType)) return `names record type ${recordType}, ${UNREACHED}`;
      const capability = CAPABILITY_OF[element.type];
      return capabilityOn(recordType, capability)
        ? null
        : `shows ${capability} of record type ${recordType}, which does not turn ${capability} on`;
    }
    case "History": {
      const { recordType } = element.props;
      return portOf(recordType) ? null : `names record type ${recordType}, ${UNREACHED}`;
    }
    default:
      return null;
  }
}

/** What a record type must turn on for each of these components to show it. */
const CAPABILITY_OF = {
  Attachments: "attachments",
  Labels: "labels",
  RecordColour: "colour",
} as const;

/** Why a button's required access or shown-when field names a record it cannot read; null when none. */
function buttonProblem(
  { requires, shownWhen }: Extract<PageElement, { type: "Button" }>["props"],
  portOf: PortOf,
): string | null {
  if (requires && !portOf(requires.recordType)) {
    return `requires ${requires.access} of record type ${requires.recordType}, ${UNREACHED}`;
  }
  if (!shownWhen) return null;
  const problem = recordFieldsProblem(shownWhen.recordType, [shownWhen.field], portOf);
  const state = problem ? null : stateFieldProblem(portOf(shownWhen.recordType)!, shownWhen);
  return problem ?? (state && `is ${state}`);
}

/** Why a record's shown fields cannot be read; who created the record counts as one it describes. */
function shownFieldsProblem(
  element: Extract<PageElement, { type: "RecordDetail" | "Field" }>,
  portOf: PortOf,
  takesCustomField: TakesCustomField,
): string | null {
  const { recordType } = element.props;
  const fields = element.type === "Field" ? [element.props.field] : element.props.fields;
  return recordFieldsProblem(recordType, fields, portOf, {
    customField: (name) => element.type === "RecordDetail" && takesCustomField(recordType, name),
    createdBy: true,
  });
}

/** The kind of field each element shows, a list in its `checkField`, and how it refuses another. */
const SHOWN_FIELD_KINDS = {
  Status: { kind: "choice", refusal: "a status, which is not a choice" },
  Markdown: { kind: "markdown", refusal: "Markdown, which is not a Markdown field" },
  Progress: { kind: "number", refusal: "progress, which is not a number" },
  RecordList: { kind: "boolean", refusal: "a check, which is not a boolean" },
} as const;

/**
 * Why a form cannot edit its fields: one absent, or on a process page one neither a person nor a
 * Markdown field; an app page's form edits every kind, custom fields too.
 */
function recordFormProblem(
  { props }: Extract<PageElement, { type: "RecordForm" }>,
  kind: PageKind,
  portOf: PortOf,
  takesCustomField: TakesCustomField,
  titleField: string | undefined,
): string | null {
  const { recordType, fields } = props;
  const problem = recordFieldsProblem(recordType, fields, portOf, {
    customField: (name) => kind === "app" && takesCustomField(recordType, name),
  });
  if (problem) return problem;
  const described = portOf(recordType)!.fields;
  if (fields.includes("labels") && described.some(({ kind }) => kind === "labels")) {
    return "shows labels in a form, which are edited with the Labels element";
  }
  const dateTime = fields.find(
    (name) => described.find((describedField) => describedField.name === name)?.kind === "datetime",
  );
  if (dateTime) {
    return `shows field ${dateTime} in a form, which cannot edit a date-time field; show it with a Field element`;
  }
  if (kind === "app") return null;
  const other = fields.find((name) => {
    const field = described.find((describedField) => describedField.name === name)!;
    if (field.kind === "text" && name === titleField) return false;
    return field.kind !== "person" && field.kind !== "markdown";
  });
  if (other)
    return `shows field ${other} in a form, which is neither a person nor a Markdown field`;
  return null;
}

/** Why the fields cannot be read, or one is not of the one kind the element shows; null when all are. */
function kindedFieldProblem(
  recordType: string,
  fieldNames: readonly string[],
  shown: { kind: FieldKind; refusal: string },
  portOf: PortOf,
): string | null {
  const problem = recordFieldsProblem(recordType, fieldNames, portOf);
  if (problem) return problem;
  const described = portOf(recordType)!.fields;
  const other = fieldNames.find(
    (name) => described.find((f) => f.name === name)!.kind !== shown.kind,
  );
  return other ? `shows field ${other} as ${shown.refusal}` : null;
}

/**
 * Why the fields cannot be read from the record type: no port the module reaches, or a field it
 * does not describe; a field `customField` takes, and `createdBy` when it shows who created the
 * record, count as described.
 */
function recordFieldsProblem(
  recordType: string,
  fieldNames: readonly string[],
  portOf: PortOf,
  {
    customField = () => false,
    createdBy = false,
  }: { customField?: (name: string) => boolean; createdBy?: boolean } = {},
): string | null {
  const port = portOf(recordType);
  if (!port) return `names record type ${recordType}, ${UNREACHED}`;
  const unknown = fieldNames.find(
    (name) =>
      !port.fields.some((field) => field.name === name) &&
      !customField(name) &&
      !(createdBy && name === CREATED_BY_FIELD),
  );
  return unknown ? `shows field ${unknown}, which ${recordType} does not describe` : null;
}

function recordListProblem(
  {
    recordType,
    columns,
    filter,
    order,
    checkField,
    selectionField,
    optionalColumns,
    views = [],
  }: RecordListProps,
  portOf: PortOf,
  canonicalId: CanonicalId,
): string | null {
  const columnsProblem =
    recordFieldsProblem(
      recordType,
      [...columns, ...(optionalColumns ?? []), ...views.flatMap((view) => view.columns ?? [])],
      portOf,
      { createdBy: true },
    ) ??
    (checkField === undefined
      ? null
      : kindedFieldProblem(recordType, [checkField], SHOWN_FIELD_KINDS.RecordList, portOf));
  if (columnsProblem) return columnsProblem;
  const port = portOf(recordType)!;
  const fields = new Map(port.fields.map((field) => [field.name, field]));
  if (selectionField !== undefined && !fields.has(selectionField)) {
    return `picks field ${selectionField}, which ${recordType} does not describe`;
  }
  const extraFields = [...(optionalColumns ?? []), selectionField, checkField].filter(
    (name) => name !== undefined,
  );
  const columnSets = views.length ? views.map((view) => view.columns ?? columns) : [columns];
  if (
    columnSets.some((shown) => new Set([...shown, ...extraFields]).size > MAX_RECORD_PORT_FIELDS)
  ) {
    return `requests more than ${MAX_RECORD_PORT_FIELDS} fields`;
  }
  for (const query of [{ filter, order }, ...views]) {
    const problem = listQueryProblem(recordType, query, port, fields, canonicalId);
    if (problem) return problem;
  }
  return null;
}
