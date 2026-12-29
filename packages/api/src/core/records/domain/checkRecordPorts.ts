import type { CustomFieldDeclaration, FieldShownWhen } from "@getbroccoli/sdk/customFields";
import type {
  FieldDescription,
  RecordPort,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { checkEach, isNamespacedBy, moduleProblem } from "../../../utils";
import { createProblem, hasColumn } from "./createProblem";
import { declaresField } from "./declaresField";
import { editableFieldsOf } from "./editableFieldsOf";
import { fieldProblem } from "./fieldProblem";
import { formulaFieldProblem } from "./formulaFieldProblem";
import { portReferences } from "./withPortReferences";

/** A module as the port check reads it: its id, the modules it depends on and its record types. */
export interface PortModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: RecordTypeRegistry;
  /** The custom fields it declares, whose ids its records' editable fields may name. */
  fields?: readonly CustomFieldDeclaration[];
}

/**
 * Refuses, naming the module and the record type, a malformed port among the modules' record
 * types, so a screen never meets a title, field or link it cannot draw. A link may also reach a
 * ported record type of core's own, such as `location`.
 */
export function checkRecordPorts(
  modules: readonly PortModule[],
  core: RecordTypeRegistry = {},
): void {
  const declared = modules.flatMap((module) =>
    Object.entries(module.recordTypes ?? {}).map(([recordType, registration]) => ({
      module,
      recordType,
      registration,
    })),
  );
  const owners = new Map<string, PortOwner>([
    ...Object.entries(core).map(
      ([recordType, registration]) =>
        [recordType, { moduleId: null, ...portOf(registration) }] as const,
    ),
    ...declared.map(
      ({ module, recordType, registration }) =>
        [recordType, { moduleId: module.id, ...portOf(registration) }] as const,
    ),
  ]);
  checkEach(declared, ({ module, recordType, registration }) =>
    checkRecordType(module, recordType, registration, owners),
  );
}

/** Each record type's module, null for core's own, whether it has a port, and its port's fields. */
type PortOwner = { moduleId: string | null; ported: boolean; fields?: readonly FieldDescription[] };
type PortOwners = ReadonlyMap<string, PortOwner>;

function portOf(registration: RecordTypeRegistration | undefined) {
  return { ported: Boolean(registration?.port), fields: registration?.port?.fields };
}

function checkManagedFields(
  module: PortModule,
  recordType: string,
  registration: RecordTypeRegistration | undefined,
): void {
  // A history line of an attachment changes the field `attachments`; no record may name one too.
  if (registration?.attachments === true && namesRecordField(registration, "attachments")) {
    throw moduleProblem(
      module.id,
      `record type ${recordType} turns attachments on and names a field attachments`,
    );
  }
  if (registration?.labels === true && namesRecordField(registration, "labels")) {
    throw moduleProblem(
      module.id,
      `record type ${recordType} turns labels on and declares its own labels field`,
    );
  }
  if (registration?.colour === true && namesRecordField(registration, "recordColour")) {
    throw moduleProblem(
      module.id,
      `record type ${recordType} turns colours on and names a field recordColour`,
    );
  }
  // Only a record read through its port shows its colour.
  if (registration?.colour === true && !registration.port) {
    throw moduleProblem(module.id, `record type ${recordType} turns colours on without a port`);
  }
  // Custom field visibility does not follow the record's property value yet.
  if (registration?.customFields && "permissions" in registration && registration.property) {
    throw moduleProblem(
      module.id,
      `record type ${recordType} registers a property and turns custom fields on`,
    );
  }
}

function checkRecordType(
  module: PortModule,
  recordType: string,
  registration: RecordTypeRegistration | undefined,
  owners: PortOwners,
): void {
  checkManagedFields(module, recordType, registration);
  if (!registration) return;
  const refuse = (reason: string) =>
    moduleProblem(module.id, `record type ${recordType} ${reason}`);
  const createReason = createProblem(registration);
  if (createReason) throw refuse(createReason);
  if (!registration.port) return;
  if (!isNamespacedBy(module.id, recordType)) {
    throw refuse(`must be named ${module.id}.<Name> to offer the record port`);
  }
  if (
    typeof registration.port.list !== "function" ||
    typeof registration.port.read !== "function"
  ) {
    throw refuse("port must offer list and read");
  }
  if (!Array.isArray(registration.port.fields)) throw refuse("port must describe its fields");
  if ("readableIds" in registration && !registration.port.object) {
    throw refuse("reads its own records, so its port must name its permission object");
  }
  const reaches = (to: string | undefined) => {
    const owner = to === undefined ? undefined : owners.get(to);
    return (
      owner?.ported === true &&
      (owner.moduleId === null ||
        owner.moduleId === module.id ||
        module.dependsOn.includes(owner.moduleId))
    );
  };
  checkPort(registration.port, refuse, reaches);
  checkFormulaFields(registration, refuse, (to) => (to ? owners.get(to)?.fields : undefined));
  checkReadOnlyFields(registration, refuse);
  checkEditableColumns(module, recordType, registration);
  for (const [field, reference] of Object.entries(portReferences(registration.port.fields))) {
    const declared = registration.references?.[field];
    if (declared !== undefined && declared !== reference) {
      throw refuse(`field ${field} must reference ${reference}, as its port field does`);
    }
  }
}

/** Refuses a formula field the type cannot read, naming the field, and an expression for no formula field. */
function checkFormulaFields(
  registration: RecordTypeRegistration,
  refuse: (reason: string) => Error,
  linkedFields: (recordType: string | undefined) => readonly FieldDescription[] | undefined,
): void {
  const port = registration.port!;
  for (const field of port.fields) {
    if (field.formula === undefined) continue;
    const reason = formulaFieldProblem(
      { ...field, formula: field.formula },
      port,
      editableFieldsOf(registration),
      linkedFields,
    );
    if (reason) throw refuse(`field ${field.name} ${reason}`);
  }
  // A list reads an expression before a column, so one on a stored field would filter by other values.
  for (const name of Object.keys(port.storage?.expressions ?? {})) {
    if (port.fields.find((field) => field.name === name)?.formula === undefined) {
      throw refuse(`names an expression for ${name}, which is no formula field`);
    }
  }
}

/** Refuses an editable field whose kind is read-only, so a save never writes one. */
function checkReadOnlyFields(
  registration: RecordTypeRegistration,
  refuse: (reason: string) => Error,
): void {
  const port = registration.port;
  if (!port) return;
  const dateTimes = new Set(
    port.fields.filter(({ kind }) => kind === "datetime").map(({ name }) => name),
  );
  const editable = editableFieldsOf(registration).find((name) => dateTimes.has(name));
  if (editable !== undefined) {
    throw refuse(`field ${editable} is a date-time field, which cannot be in editableFields`);
  }
  const sensitive =
    "permissions" in registration
      ? (registration.permissions.sensitiveFields ?? []).find((name) => dateTimes.has(name))
      : undefined;
  if (sensitive !== undefined) {
    throw refuse(`field ${sensitive} is a date-time field, which cannot be in sensitiveFields`);
  }
}

/**
 * Refuses a field whose update the type allows but whose storage has no defined column, naming the
 * field, so a save never writes into the wrong column. A custom field's value lives in the type's
 * fields column, so it needs none. A port without storage saves nothing itself.
 */
function checkEditableColumns(
  module: PortModule,
  recordType: string,
  registration: RecordTypeRegistration,
): void {
  const port = registration.port;
  const storage = port?.storage;
  if (!storage) return;
  const fields = editableFieldsOf(registration);
  const custom = (field: string) =>
    registration.customFields !== undefined &&
    (field.startsWith("custom.") || declaresField(module.fields, recordType, registration, field));
  const missing = fields.find((field) => !custom(field) && !hasColumn(port, field));
  if (missing !== undefined) {
    const kind = port.fields.find(({ name }) => name === missing)?.kind;
    throw moduleProblem(
      module.id,
      `${port.label}'s editable field ${missing} has no ${kind === "money" ? "money columns" : "column"} in its storage`,
    );
  }
  const money = Object.entries(storage.money ?? {});
  const used = new Set([
    storage.id.name,
    ...Object.values(storage.columns).map(({ name }) => name),
  ]);
  for (const [field, { minor, currency }] of money) {
    if (minor.name === currency.name || used.has(minor.name) || used.has(currency.name)) {
      throw moduleProblem(
        module.id,
        `${port.label}'s money field ${field} shares a storage column`,
      );
    }
    used.add(minor.name);
    used.add(currency.name);
  }
}

function namesRecordField(registration: RecordTypeRegistration, field: string): boolean {
  if (registration.port?.fields.some(({ name }) => name === field)) return true;
  return "permissions" in registration && registration.permissions.editableFields.includes(field);
}

function checkPort(
  port: RecordPort,
  refuse: (reason: string) => Error,
  reaches: (to: string | undefined) => boolean,
): void {
  const names = new Set<string>();
  for (const field of port.fields) {
    if (names.has(field.name)) throw refuse(`has two fields named ${field.name}`);
    names.add(field.name);
    if (field.kind === "labels")
      throw refuse(`field ${field.name} uses the labels kind reserved for core`);
    const fieldReason = fieldProblem(field, reaches);
    if (fieldReason) throw refuse(`field ${field.name} ${fieldReason}`);
    if (field.groupable && !port.groups)
      throw refuse(`marks ${field.name} groupable without groups`);
    if (field.shownWhen && !decides(port.fields, field.shownWhen)) {
      const { field: name, values } = field.shownWhen;
      throw refuse(
        `field ${field.name} shows when ${name} holds ${values.join(", ")}, which is not a choice option or link of a field without a rule`,
      );
    }
  }
  if (!port.fields.some((field) => field.name === port.title && field.kind === "text")) {
    throw refuse(`names title ${port.title}, which is not one of its text fields`);
  }
  if (port.closedWhen) {
    const { field, values } = port.closedWhen;
    const choice = port.fields.find(({ name }) => name === field);
    if (choice?.kind !== "choice" || !choice.filterable) {
      throw refuse(`closedWhen on ${field} must name a filterable choice field`);
    }
    if (!values?.length) throw refuse(`closedWhen on ${field} must name at least one option`);
    for (const value of values) {
      if (!choice.options?.some(({ id }) => id === value)) {
        throw refuse(`closedWhen on ${field} names an unknown option ${value}`);
      }
    }
  }
}

/** Whether a rule names a link, or a choice and its options, among the port's fields without a rule. */
function decides(fields: readonly FieldDescription[], rule: FieldShownWhen): boolean {
  const controller = fields.find(({ name }) => name === rule.field);
  if (!controller || controller.shownWhen || rule.values.length === 0) return false;
  if (controller.kind === "link") return true;
  const ids = controller.options?.map(({ id }) => id) ?? [];
  return controller.kind === "choice" && rule.values.every((value) => ids.includes(value));
}
