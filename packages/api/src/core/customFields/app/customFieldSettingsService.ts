import { ApplicationError, type FieldError, invalidInput, type Logger } from "@getbroccoli/sdk";
import type { CustomFieldOption, CustomFieldType } from "@getbroccoli/sdk/customFields";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type CustomField,
  SETTINGS_MODULE,
  settingsFieldErrors,
  shownRuleErrors,
  settingsFieldLimitErrors,
} from "../domain";
import type {
  CustomFieldDefinitions,
  CustomFieldRecord,
  DefinitionChange,
  DefinitionDraft,
} from "./customFieldDefinitions";
import {
  refuseNamedField,
  refuseSensitiveChange,
  refuseSensitiveWithoutPermissionObject,
} from "./sensitiveFieldChange";
import {
  settingsFieldAfter,
  settingsFieldDefinition,
  type CustomFieldCreateInput,
  type CustomFieldUpdateInput,
} from "./settingsFieldDefinition";

/** A field admins add in Settings: one of People's or Tasks', which they create, change and delete there. */
export interface CustomFieldSettingsService {
  /** Every record type that takes custom fields, with its built-in fields and all its module and Settings fields, inactive ones too. Admins only. */
  listCustomFieldRecords: (ctx: SecurityContext) => Promise<CustomFieldRecord[]>;
  /** Adds a field of this type to the record type, at the position after its last field; refuses a label or options its rules refuse. Admins only. */
  createCustomField: (ctx: SecurityContext, input: CustomFieldCreateInput) => Promise<CustomField>;
  /**
   * Changes the parts given: a part left out stays, and `options` is every option in its new order,
   * a new one named after its label; a removed or left-out option is refused, as is making a field
   * inactive while a process uses it. Admins only.
   */
  updateCustomField: (ctx: SecurityContext, input: CustomFieldUpdateInput) => Promise<CustomField>;
  /** Removes a field nothing has used; refuses one a record, its history or a process holds. Admins only. */
  deleteCustomField: (
    ctx: SecurityContext,
    input: { id: string },
  ) => Promise<{ deletedId: string }>;
}

/** What one change logs: which change, of which field on which record type, and by whom. */
interface FieldChangeLog {
  action: "create" | "update" | "delete";
  fieldId?: string;
  recordType?: string;
  by?: string;
}

export function createCustomFieldSettingsService({
  definitions,
  logger,
}: {
  definitions: CustomFieldDefinitions;
  logger: Logger;
}): CustomFieldSettingsService {
  return {
    async listCustomFieldRecords(ctx) {
      ctx.require("MANAGE_WORKSPACE");
      return definitions.records();
    },
    async createCustomField(ctx, input) {
      ctx.require("MANAGE_WORKSPACE");
      if (input.sensitive === true) requireSensitiveChange(ctx);
      const log: FieldChangeLog = {
        action: "create",
        recordType: input.recordType,
        by: ctx.user?.userId,
      };
      try {
        const field = await definitions.change((draft) => addField(draft, input), ctx);
        logger.info({ ...log, fieldId: field.id, changed: FIELD_PROPERTIES }, "Added a field");
        return field;
      } catch (error) {
        logRefusal(logger, log, error);
        throw error;
      }
    },
    async updateCustomField(ctx, input) {
      ctx.require("MANAGE_WORKSPACE");
      if (input.sensitive !== undefined) requireSensitiveChange(ctx);
      const log: FieldChangeLog = {
        action: "update",
        fieldId: input.id,
        by: ctx.user?.userId,
      };
      try {
        const { field, changed } = await definitions.change(
          (draft) => changeField(draft, input),
          ctx,
        );
        logger.info(
          { ...log, recordType: field.recordType, changed },
          "Changed a field in Settings",
        );
        return field;
      } catch (error) {
        logRefusal(logger, log, error);
        throw error;
      }
    },
    async deleteCustomField(ctx, { id }) {
      ctx.require("MANAGE_WORKSPACE");
      const log: FieldChangeLog = { action: "delete", fieldId: id, by: ctx.user?.userId };
      try {
        const { field, rulesDropped } = await definitions.change(
          (draft) => removeField(draft, id),
          ctx,
        );
        logger.info(
          { ...log, recordType: field.recordType, rulesDropped },
          "Deleted a field in Settings",
        );
        return { deletedId: id };
      } catch (error) {
        logRefusal(logger, log, error);
        throw error;
      }
    },
  };
}

/** The field the input describes, added to the record type's fields, once the rules for it pass. */
async function addField(
  draft: DefinitionDraft,
  input: CustomFieldCreateInput,
): Promise<DefinitionChange<CustomField>> {
  const record = recordTypeOf(draft.records, input.recordType);
  refuseSensitiveWithoutPermissionObject(record, input.sensitive === true);
  refuseInvalid([
    ...settingsFieldLimitErrors(settingsFieldsOf(record).length),
    ...settingsFieldErrors(fieldForRules(input), activeLabelsOf(record)),
  ]);
  const field = settingsFieldDefinition(input, record, draft.stored);
  refuseInvalid(shownRuleErrors(field, activeFieldsOf(record)));
  // A stale grant on the id this label gives would hand the new field to its profile at once.
  if (field.sensitive) await refuseNamedField(draft, field);
  return { next: [...draft.stored, field], result: field };
}

/** The field with the parts the input changes, once the rules for it pass; a process's field stays active. */
async function changeField(
  draft: DefinitionDraft,
  input: CustomFieldUpdateInput,
): Promise<DefinitionChange<{ field: CustomField; changed: string[] }>> {
  const before = settingsFieldOf(draft.stored, input.id);
  const record = recordTypeOf(draft.records, before.recordType);
  refuseSensitiveWithoutPermissionObject(record, input.sensitive !== undefined);
  const after = settingsFieldAfter(before, input);
  refuseInvalid(settingsFieldErrors(after, activeLabelsOf(record, before.id)));
  // Only a rule sent is checked, so one its controlling field no longer meets blocks no other change.
  if (input.shownWhen !== undefined) refuseInvalid(shownRuleErrors(after, activeFieldsOf(record)));
  await refuseProcessUse(draft, before, after);
  await refuseSensitiveChange(draft, before, after);
  return {
    next: draft.stored.map((field) => (field.id === before.id ? after : field)),
    result: { field: after, changed: changedProperties(before, after) },
  };
}

/** The field the id names, removed once nothing has used it. */
async function removeField(
  draft: DefinitionDraft,
  id: string,
): Promise<DefinitionChange<{ field: CustomField; rulesDropped: string[] }>> {
  const field = settingsFieldOf(draft.stored, id);
  await refuseNamedField(draft, field);
  const inUse = (await draft.processesUsing(field)).length > 0;
  if (inUse || (await draft.holdsValue(field))) {
    throw new ApplicationError(
      "CONFLICT",
      "Records or their history hold values of this field. Make it inactive instead.",
    );
  }
  return {
    next: draft.stored
      .filter((stored) => stored.id !== field.id)
      .map((stored) =>
        stored.shownWhen?.field === field.id ? { ...stored, shownWhen: undefined } : stored,
      ),
    result: {
      field,
      rulesDropped: draft.stored
        .filter((stored) => stored.shownWhen?.field === field.id)
        .map((stored) => stored.id),
    },
  };
}

/** Refuses making a field inactive while a process still reads it. */
async function refuseProcessUse(
  draft: DefinitionDraft,
  before: CustomField,
  after: CustomField,
): Promise<void> {
  if (!before.active || after.active) return;
  const [processKey] = await draft.processesUsing(after);
  if (processKey) {
    throw new ApplicationError(
      "CONFLICT",
      `This field must stay active while process ${processKey} uses it.`,
    );
  }
}

/** The field the id names, refusing an unknown id and a module's own field. */
function settingsFieldOf(stored: readonly CustomField[], id: string): CustomField {
  const field = stored.find(({ id: storedId }) => storedId === id);
  if (!field) throw new ApplicationError("NOT_FOUND", "No custom field has this id.");
  if (field.module !== SETTINGS_MODULE) {
    throw new ApplicationError(
      "NOT_FOUND",
      `Module ${field.module} adds this field; change it in its module.`,
    );
  }
  return field;
}

/** The record type with this key; refuses one that does not list the fields admins add. */
function recordTypeOf(
  records: readonly CustomFieldRecord[],
  recordType: string,
): CustomFieldRecord {
  const record = records.find((record) => record.recordType === recordType);
  if (!record) throw invalidInput([{ field: "recordType", code: "unknown" }]);
  return record;
}

/** The field as the rules for its label and options see it; a new option starts active. */
function fieldForRules(input: CustomFieldCreateInput): {
  type: CustomFieldType;
  label: string;
  options: { label: string; active: boolean }[];
} {
  return {
    type: input.type,
    label: input.label.trim(),
    options: (input.options ?? []).map(({ label }) => ({ label: label.trim(), active: true })),
  };
}

/** The labels of the record type's built-in fields and its active module and Settings fields, the field itself left out. */
function activeLabelsOf(record: CustomFieldRecord, exceptId?: string): string[] {
  return [
    ...record.builtInFields.map(({ label }) => label),
    ...record.fields
      .filter((field) => field.active && field.id !== exceptId)
      .map(({ label }) => label),
  ];
}

/** The record type's built-in fields and its active module and Settings fields, as a rule reads them. */
function activeFieldsOf(record: CustomFieldRecord) {
  return {
    builtInFields: record.builtInFields,
    fields: record.fields.filter(({ active }) => active),
  };
}

/** The record type's fields admins add in Settings, inactive ones too. */
function settingsFieldsOf(record: CustomFieldRecord): readonly CustomField[] {
  return record.fields.filter(({ module }) => module === SETTINGS_MODULE);
}

/** The names of the field's parts this change altered. */
function changedProperties(before: CustomField, after: CustomField): string[] {
  return [
    ...FIELD_PROPERTIES.filter((name) => before[name] !== after[name]),
    ...(sameOptions(before.options, after.options) ? [] : ["options"]),
    ...(JSON.stringify(before.shownWhen) === JSON.stringify(after.shownWhen) ? [] : ["shownWhen"]),
  ];
}

function sameOptions(
  before: readonly CustomFieldOption[],
  after: readonly CustomFieldOption[],
): boolean {
  return (
    before.length === after.length &&
    before.every((option, index) => {
      const other = after[index]!;
      return (
        option.id === other.id &&
        option.label === other.label &&
        option.position === other.position &&
        option.active === other.active
      );
    })
  );
}

/** A sensitive change needs change-permissions too, made by the caller themselves. */
function requireSensitiveChange(ctx: SecurityContext): void {
  ctx.require("MANAGE_PERMISSIONS");
  ctx.requireOwnIdentity();
}

/** A refused change with the code that refused it; an unexpected failure is no refusal and is logged where it surfaces. */
function logRefusal(logger: Logger, log: FieldChangeLog, error: unknown): void {
  if (!(error instanceof ApplicationError)) return;
  logger.info(
    { ...log, reason: error.fieldErrors[0]?.code ?? error.code },
    "Refused a field change in Settings",
  );
}

function refuseInvalid(errors: readonly FieldError[]): void {
  if (errors.length > 0) throw invalidInput([...errors]);
}

/** The parts of a field an update may change, in the order its log names them. */
const FIELD_PROPERTIES = ["label", "position", "inList", "active", "sensitive"] as const;
