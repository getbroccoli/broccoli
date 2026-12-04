import type { CustomField } from "./customField";
import { refusal } from "./customField";

/** A load the stored definitions refuse: it would lose data. Starting again does not help. */
export class CustomFieldDefinitionsRefused extends Error {
  constructor(
    readonly moduleId: string,
    readonly fieldId: string,
    message: string,
  ) {
    super(message);
    this.name = "CustomFieldDefinitionsRefused";
  }
}

/**
 * Throws `CustomFieldDefinitionsRefused` for the first declared change that would lose data against
 * the stored definitions: a new type or record type, a removed option, a field its running module
 * no longer declares, or a sensitive field made ordinary while records hold values.
 */
export function checkDefinitionChanges(input: {
  declared: readonly CustomField[];
  stored: readonly CustomField[];
  /** Every module of the build, with fields or not. */
  moduleIds: readonly string[];
  /** The stored fields that some record holds a value of. */
  fieldsWithValues: ReadonlySet<string>;
}): void {
  const declaredById = new Map(input.declared.map((field) => [field.id, field]));
  for (const before of input.stored) {
    const after = declaredById.get(before.id);
    if (!after) {
      if (input.moduleIds.includes(before.module)) {
        refuse(before, "cannot be removed; mark it inactive instead");
      }
      continue;
    }
    checkChange(before, after, input.fieldsWithValues);
  }
}

function checkChange(
  before: CustomField,
  after: CustomField,
  fieldsWithValues: ReadonlySet<string>,
): void {
  if (before.type !== after.type) {
    refuse(after, `cannot change its type from ${before.type} to ${after.type}`);
  }
  if (before.on !== after.on) {
    refuse(after, `cannot move from ${before.on} to ${after.on}`);
  }
  const removed = before.options.find(
    ({ id }) => !after.options.some((option) => option.id === id),
  );
  if (removed) {
    refuse(after, `cannot remove option ${removed.id}; mark it inactive instead`);
  }
  if (before.sensitive && !after.sensitive && fieldsWithValues.has(after.id)) {
    refuse(after, "cannot stop being sensitive while records or their history hold values");
  }
}

/**
 * Throws `CustomFieldDefinitionsRefused` for the first field a process uses that is neither a
 * host's own nor an active custom field after this load, since its runs read it.
 */
export function checkFieldsInUse(input: {
  declared: readonly CustomField[];
  stored: readonly CustomField[];
  /** The fields hosts give processes themselves, such as `startDate`. */
  builtIn: ReadonlySet<string>;
  uses: readonly { processKey: string; fields: readonly string[] }[];
}): void {
  const declaredById = new Map(input.declared.map((field) => [field.id, field]));
  const storedById = new Map(input.stored.map((field) => [field.id, field]));
  for (const { processKey, fields } of input.uses) {
    for (const id of fields) {
      if (input.builtIn.has(id) || declaredById.get(id)?.active) continue;
      const field = declaredById.get(id) ?? storedById.get(id);
      if (field) refuse(field, `must stay active while process ${processKey} uses it`);
      const module = id.split(".")[0]!;
      refuse({ module, id }, `is used by process ${processKey} but no module declares it`);
    }
  }
}

function refuse({ module, id }: Pick<CustomField, "module" | "id">, reason: string): never {
  throw new CustomFieldDefinitionsRefused(module, id, refusal(module, id, reason).message);
}
