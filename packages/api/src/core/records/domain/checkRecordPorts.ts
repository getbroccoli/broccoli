import type {
  FieldDescription,
  RecordPort,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { checkEach, isNamespacedBy, moduleProblem } from "../../../utils";
import { portReferences } from "./withPortReferences";

/** A module as the port check reads it: its id, the modules it depends on and its record types. */
export interface PortModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: RecordTypeRegistry;
}

/**
 * Refuses, naming the module and the record type, a malformed port among the modules' record
 * types, so a screen never meets a title, field or link it cannot draw.
 */
export function checkRecordPorts(modules: readonly PortModule[]): void {
  const declared = modules.flatMap((module) =>
    Object.entries(module.recordTypes ?? {}).map(([recordType, registration]) => ({
      module,
      recordType,
      registration,
    })),
  );
  const owners = new Map(
    declared.map(({ module, recordType, registration }) => [
      recordType,
      { moduleId: module.id, ported: Boolean(registration?.port) },
    ]),
  );
  checkEach(declared, ({ module, recordType, registration }) =>
    checkRecordType(module, recordType, registration, owners),
  );
}

type PortOwners = ReadonlyMap<string, { moduleId: string; ported: boolean }>;

function checkRecordType(
  module: PortModule,
  recordType: string,
  registration: RecordTypeRegistration | undefined,
  owners: PortOwners,
): void {
  // A history line of an attachment changes the field `attachments`; no record may name one too.
  if (registration?.attachments === true && namesAttachmentsField(registration)) {
    throw moduleProblem(
      module.id,
      `record type ${recordType} turns attachments on and names a field attachments`,
    );
  }
  if (!registration?.port) return;
  const refuse = (reason: string) =>
    moduleProblem(module.id, `record type ${recordType} ${reason}`);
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
      (owner.moduleId === module.id || module.dependsOn.includes(owner.moduleId))
    );
  };
  checkPort(registration.port, refuse, reaches);
  for (const [field, reference] of Object.entries(portReferences(registration.port.fields))) {
    const declared = registration.references?.[field];
    if (declared !== undefined && declared !== reference) {
      throw refuse(`field ${field} must reference ${reference}, as its port field does`);
    }
  }
}

function namesAttachmentsField(registration: RecordTypeRegistration): boolean {
  if (registration.port?.fields.some(({ name }) => name === "attachments")) return true;
  return (
    "permissions" in registration && registration.permissions.editableFields.includes("attachments")
  );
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
    const fieldReason = invalidField(field, reaches);
    if (fieldReason) throw refuse(`field ${field.name} ${fieldReason}`);
  }
  if (!port.fields.some((field) => field.name === port.title && field.kind === "text")) {
    throw refuse(`names title ${port.title}, which is not one of its text fields`);
  }
}

/** Why a field cannot be drawn or ordered, or null when it can. */
function invalidField(
  field: FieldDescription,
  reaches: (to: string | undefined) => boolean,
): string | null {
  if (field.options && field.kind !== "choice") {
    return "has options, which only a choice field has";
  }
  if (field.required && field.kind === "choice" && !field.options?.length) {
    return "is required, which needs options";
  }
  if (field.default !== undefined && field.kind !== "choice") {
    return "has a default, which only a choice field has";
  }
  if (field.default !== undefined && !field.options?.some(({ id }) => id === field.default)) {
    return `has default ${field.default}, which is not one of its options`;
  }
  if (field.to !== undefined && field.kind !== "link") {
    return "has to, which only a link field has";
  }
  if (field.sortable && (field.kind === "person" || field.kind === "link")) {
    return "is sortable, which a person or link field cannot be";
  }
  if (
    (field.kind === "markdown" || field.kind === "people") &&
    (field.sortable || field.filterable)
  ) {
    const flag = field.sortable ? "sortable" : "filterable";
    return `is ${flag}, which a Markdown or people field cannot be`;
  }
  if (field.kind === "link" && !reaches(field.to)) {
    return "must link to a record type with a port of this module or one it depends on";
  }
  return null;
}
