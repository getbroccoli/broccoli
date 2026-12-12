import { satisfies } from "semver";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type {
  FieldKind,
  RecordPort,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import {
  CREATED_BY_FIELD,
  PAGE_CATALOG_VERSION,
  type PageElement,
  type PageKind,
  type PageSpec,
  parsePageSpec,
  portFilterOf,
  type RecordListFilter,
  type RecordListProps,
} from "@getbroccoli/web-sdk/pages";

import { MAX_RECORD_PORT_FIELDS, parseRecordListArgs } from "../../records";
import { saveFieldProblem } from "./saveFieldProblem";
import { conditionWithToday, usesToday } from "./withToday";

/** A module as a page check reads it: its id, the modules it depends on, and its record types. */
export interface PageModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: RecordTypeRegistry;
}

/** Reads a record type's port, if the declaring module reaches it. */
export type PortOf = (recordType: string) => RecordPort | undefined;

/** Whether a record type the declaring module reaches turns attachments on. */
export type AttachmentsOn = (recordType: string) => boolean;

/** Whether a record type's records take custom fields, whose `custom.<id>` names a `RecordDetail` may show. */
export type TakesCustomFields = (recordType: string) => boolean;

/** A record id in its type's stored form, as a link filter's value; null when the type refuses it. */
export type CanonicalId = (recordType: string, id: string) => string | null;

export const UNREACHED = "which has no record port in the module or a module it depends on";

/** Any day stands in for `$today`, which each run fills; startup checks only that a date fits. */
const SAMPLE_TODAY = parseCalendarDate("2000-01-01")!;

/** For each module, the registration of a record type it owns or owns a module it depends on. */
export function reachedRegistrations(
  modules: readonly PageModule[],
): (module: PageModule) => (recordType: string) => RecordTypeRegistration | undefined {
  const registrations = registrationsByType(modules);
  return (module) => (recordType) => {
    const owned = registrations.get(recordType);
    const reached =
      owned && (owned.moduleId === module.id || module.dependsOn.includes(owned.moduleId));
    return reached ? owned.registration : undefined;
  };
}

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
  attachmentsOn: AttachmentsOn,
  takesCustomFields: TakesCustomFields,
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
      attachmentsOn,
      takesCustomFields,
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

/** The record types modules register, by type, with the module registering each. */
function registrationsByType(modules: readonly PageModule[]) {
  const registrations = new Map<
    string,
    { moduleId: string; registration: RecordTypeRegistration }
  >();
  for (const { id, recordTypes = {} } of modules) {
    for (const [recordType, registration] of Object.entries(recordTypes)) {
      if (registration) registrations.set(recordType, { moduleId: id, registration });
    }
  }
  return registrations;
}

/** Why an element reading records cannot read them through a port the module reaches; null when none. */
function recordReadProblem(
  element: PageElement,
  kind: PageKind,
  portOf: PortOf,
  canonicalId: CanonicalId,
  attachmentsOn: AttachmentsOn,
  takesCustomFields: TakesCustomFields,
  titleField: string | undefined,
): string | null {
  switch (element.type) {
    case "RecordList":
      return recordListProblem(element.props, portOf, canonicalId);
    case "RecordDetail": {
      const name = element.props.recordType;
      return recordFieldsProblem(name, element.props.fields, portOf, {
        customFields: takesCustomFields(name),
        createdBy: true,
      });
    }
    case "Field":
      return recordFieldsProblem(element.props.recordType, [element.props.field], portOf, {
        createdBy: true,
      });
    case "RecordForm":
      return recordFormProblem(element, kind, portOf, titleField);
    case "Button": {
      const { requires } = element.props;
      return requires && !portOf(requires.recordType)
        ? `requires ${requires.access} of record type ${requires.recordType}, ${UNREACHED}`
        : null;
    }
    case "Status":
    case "Markdown": {
      const { recordType, field } = element.props;
      return kindedFieldProblem(recordType, [field], SHOWN_FIELD_KINDS[element.type], portOf);
    }
    case "Progress": {
      const { recordType, done, total } = element.props;
      return kindedFieldProblem(recordType, [done, total], SHOWN_FIELD_KINDS.Progress, portOf);
    }
    case "Attachments": {
      const { recordType } = element.props;
      if (!portOf(recordType)) return `names record type ${recordType}, ${UNREACHED}`;
      return attachmentsOn(recordType)
        ? null
        : `shows attachments of record type ${recordType}, which does not turn attachments on`;
    }
    case "History": {
      const { recordType } = element.props;
      return portOf(recordType) ? null : `names record type ${recordType}, ${UNREACHED}`;
    }
    default:
      return null;
  }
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
 * Markdown field; an app page's form edits every kind.
 */
function recordFormProblem(
  { props }: Extract<PageElement, { type: "RecordForm" }>,
  kind: PageKind,
  portOf: PortOf,
  titleField: string | undefined,
): string | null {
  const { recordType, fields } = props;
  const problem = recordFieldsProblem(recordType, fields, portOf);
  if (problem || kind === "app") return problem;
  const described = portOf(recordType)!.fields;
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
 * does not describe; a Settings field when `customFields`, and `createdBy` when it shows who
 * created the record, count as described.
 */
function recordFieldsProblem(
  recordType: string,
  fieldNames: readonly string[],
  portOf: PortOf,
  { customFields = false, createdBy = false } = {},
): string | null {
  const port = portOf(recordType);
  if (!port) return `names record type ${recordType}, ${UNREACHED}`;
  const unknown = fieldNames.find(
    (name) =>
      !port.fields.some((field) => field.name === name) &&
      !(customFields && isCustomFieldName(name)) &&
      !(createdBy && name === CREATED_BY_FIELD),
  );
  return unknown ? `shows field ${unknown}, which ${recordType} does not describe` : null;
}

/** A name a page gives a Settings field, which the start accepts as a well-formed one on an opted-in type. */
const CUSTOM_FIELD_NAME = /^custom\.[a-z][a-zA-Z0-9]*$/;

function isCustomFieldName(name: string): boolean {
  return CUSTOM_FIELD_NAME.test(name);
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

function listQueryProblem(
  recordType: string,
  { filter = [], order }: Pick<RecordListProps, "filter" | "order">,
  port: RecordPort,
  fields: ReadonlyMap<string, RecordPort["fields"][number]>,
  canonicalId: CanonicalId,
): string | null {
  if (order && !fields.get(order.field)?.sortable) {
    return `sorts on field ${order.field}, which ${recordType} does not mark sortable`;
  }
  const unfiltered = filter.find(({ field }) => !fields.get(field)?.filterable);
  if (unfiltered) {
    return `filters on field ${unfiltered.field}, which ${recordType} does not mark filterable`;
  }
  const undated = filter.find(
    (condition) => usesToday(condition) && fields.get(condition.field)!.kind !== "date",
  );
  if (undated) return `uses $today on field ${undated.field}, which is not a date`;
  // A value read from the page's state is known only in the browser; the port checks it on each read.
  const refused = filter.find(
    (condition) => !readsState(condition.equals) && !portTakes(port, condition, canonicalId),
  );
  if (refused) {
    return `filters on field ${refused.field} with an operator or value its kind does not take`;
  }
  return null;
}

/** Whether the port's own list parsing takes the condition, as it will on each run. */
function portTakes(
  port: RecordPort,
  condition: RecordListFilter,
  canonicalId: CanonicalId,
): boolean {
  try {
    // `isMe` needs no one in particular.
    parseRecordListArgs(
      port.fields,
      { filter: [portFilterOf(conditionWithToday(condition, SAMPLE_TODAY))] },
      { employeeId: null, canonicalId },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads ids as the modules' record types do. shortcut: a link to a core record type, which no
 * module declares, passes any id; check it when a page may filter on one.
 */
export function canonicalIdOf(modules: readonly PageModule[]): CanonicalId {
  const registrations = new Map(
    modules.flatMap(({ recordTypes = {} }) => Object.entries(recordTypes)),
  );
  return (recordType, id) => {
    const registration = registrations.get(recordType);
    return registration ? registration.canonicalId(id) : id;
  };
}

function readsState(value: unknown): boolean {
  return typeof value === "object" && value !== null && "$state" in value;
}
