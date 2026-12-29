import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type {
  RecordPort,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { SETTINGS_FIELDS } from "@getbroccoli/web-sdk/pages";

import { declaresField } from "../../records";

/** A module as a page check reads it: its id, the modules it depends on, its record types and the custom fields it declares. */
export interface PageModule {
  id: string;
  dependsOn: readonly string[];
  recordTypes?: RecordTypeRegistry;
  fields?: readonly CustomFieldDeclaration[];
}

/** Reads a record type's port, if the declaring module reaches it. */
export type PortOf = (recordType: string) => RecordPort | undefined;

/** Whether a record type the declaring module reaches turns the named capability on. */
export type RecordCapabilityOn = (
  recordType: string,
  capability: "attachments" | "labels" | "colour",
) => boolean;

/** Whether a record type's records take custom fields. */
type TakesCustomFields = (recordType: string) => boolean;

/**
 * Whether a page may name `field` as a custom field of a record type that takes them: a well-formed
 * Settings field name `custom.<id>`, `custom.*` for all of them, or a field a module declares on the type.
 */
export type TakesCustomField = (recordType: string, field: string) => boolean;

/** A record id in its type's stored form, as a link filter's value; null when the type refuses it. */
export type CanonicalId = (recordType: string, id: string) => string | null;

export interface PageRecordChecks {
  registrationOf: (recordType: string) => RecordTypeRegistration | undefined;
  portOf: PortOf;
  canonicalId: CanonicalId;
  capabilityOn: RecordCapabilityOn;
  takesCustomFields: TakesCustomFields;
  takesCustomField: TakesCustomField;
}

/** Record checks for a page's module and the modules it depends on. */
export function pageRecordChecks(
  modules: readonly PageModule[],
): (module: PageModule) => PageRecordChecks {
  const registrations = registrationsByType(modules);
  const declarations = modules.flatMap(({ fields = [] }) => fields);
  return (module) => {
    const registrationOf = (recordType: string) => {
      const owner = registrations.get(recordType);
      if (!owner) return undefined;
      return owner.moduleId === module.id || module.dependsOn.includes(owner.moduleId)
        ? owner.registration
        : undefined;
    };
    return {
      registrationOf,
      portOf: (recordType) => registrationOf(recordType)?.port,
      canonicalId: (recordType, id) => {
        const owner = registrations.get(recordType);
        // A core record type has no page declaration with an id parser.
        return owner ? owner.registration.canonicalId(id) : id;
      },
      capabilityOn: (recordType, capability) => registrationOf(recordType)?.[capability] === true,
      takesCustomFields: (recordType) => registrationOf(recordType)?.customFields !== undefined,
      takesCustomField: (recordType, field) => {
        const registration = registrationOf(recordType);
        return (
          registration?.customFields !== undefined &&
          (isCustomFieldName(field) || declaresField(declarations, recordType, registration, field))
        );
      },
    };
  };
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

/** A name a page gives a Settings field, or all of them, which the start accepts as a well-formed one on an opted-in type. */
const CUSTOM_FIELD_NAME = /^custom\.[a-z][a-zA-Z0-9]*$/;

function isCustomFieldName(name: string): boolean {
  return name === SETTINGS_FIELDS || CUSTOM_FIELD_NAME.test(name);
}
