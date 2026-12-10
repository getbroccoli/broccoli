import {
  type CustomFieldDeclaration,
  type CustomFieldDefinition,
  customFieldDeclarationSchema,
} from "@getbroccoli/sdk/customFields";
import type { RecordType } from "@getbroccoli/sdk/records";

import { checkEach, moduleProblem } from "../../../utils";

/** A custom field as core serves it: its definition, the module that declares it and the record type it is on. */
export interface CustomField extends CustomFieldDefinition {
  module: string;
  recordType: RecordType;
}

/** A module of the build and the custom fields it declares. */
export interface DeclaringModule {
  id: string;
  fields?: readonly CustomFieldDeclaration[];
}

/** The module whose fields admins add in Settings, which no module may take the id of. */
export const SETTINGS_MODULE = "custom";

/** The record types that accept custom fields, by the GraphQL type a declaration's `on` names; `on` may also name the record type key. */
export type CustomFieldHosts = ReadonlyMap<string, RecordType>;

/**
 * Every module's declarations with defaults applied, in position order; throws, naming the module
 * and the field, a declaration of the wrong shape, named outside its module, declared twice or on a
 * record type that takes no custom fields.
 */
export function parseDeclarations(
  modules: readonly DeclaringModule[],
  hosts: CustomFieldHosts,
): CustomField[] {
  const fields: CustomField[] = [];
  checkEach(modules, (module) => {
    const declared: unknown = module.fields;
    if (declared !== undefined && !Array.isArray(declared)) {
      throw moduleProblem(module.id, `fields must be a list of custom field declarations`);
    }
    checkEach(module.fields ?? [], (declaration, index) => {
      const definition = parseShape(module.id, declaration, index);
      // Before the name check, so a module repeating another's field hears that it is taken.
      if (fields.some(({ id }) => id === definition.id)) {
        throw refusal(module.id, definition.id, "is declared more than once");
      }
      fields.push(placeOnHost(module.id, definition, hosts));
    });
  });
  return fields.toSorted(byPosition);
}

/** Fields of one record type in the order people read them: by position, then module, then id. */
export function byPosition(a: CustomField, b: CustomField): number {
  return a.position - b.position || a.module.localeCompare(b.module) || a.id.localeCompare(b.id);
}

/** The field its changes have in history, apart from a module's own history fields such as `timeOff.*`. */
export function historyField(fieldId: string): string {
  return `fields.${fieldId}`;
}

/** An error naming the declaring module and the field, as every refused declaration reads. */
export function refusal(moduleId: string, fieldId: string, reason: string): Error {
  return moduleProblem(moduleId, `custom field ${fieldId} ${reason}`);
}

/** The part of a field id after its module's prefix. */
const FIELD_NAME = /^[a-z][a-zA-Z0-9]*$/;

function parseShape(
  moduleId: string,
  declaration: CustomFieldDeclaration,
  index: number,
): CustomFieldDefinition {
  const parsed = customFieldDeclarationSchema.safeParse(declaration);
  if (parsed.success) return parsed.data;
  const rawId = (declaration as { id?: unknown } | null)?.id;
  const named = typeof rawId === "string" ? rawId : `#${index + 1}`;
  const property = parsed.error.issues[0]!.path.join(".") || "declaration";
  throw refusal(moduleId, named, `has an invalid ${property}`);
}

/** The field on its record type; refuses a name outside its module and a type that takes no fields. */
function placeOnHost(
  moduleId: string,
  definition: CustomFieldDefinition,
  hosts: CustomFieldHosts,
): CustomField {
  const prefix = `${moduleId}.`;
  if (!definition.id.startsWith(prefix) || !FIELD_NAME.test(definition.id.slice(prefix.length))) {
    throw refusal(
      moduleId,
      definition.id,
      `must be named ${moduleId}.<name>, the name a lowercase letter then letters or digits`,
    );
  }
  const recordType = hosts.get(definition.on) ?? recordTypeNamed(hosts, definition.on);
  if (!recordType) {
    throw refusal(moduleId, definition.id, `is on ${definition.on}, which takes no custom fields`);
  }
  return { ...definition, module: moduleId, recordType };
}

/** The record type whose key `on` names, as a Settings field names its record type. */
function recordTypeNamed(hosts: CustomFieldHosts, on: string): RecordType | undefined {
  for (const recordType of hosts.values()) if (recordType === on) return recordType;
  return undefined;
}
