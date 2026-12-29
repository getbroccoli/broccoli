import { type CustomField, refusal, SETTINGS_MODULE } from "./customField";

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

/** The record types a process runs on, and the date, employee and custom fields of theirs it reads or writes. */
export interface ProcessFieldUses {
  processKey: string;
  recordTypes: readonly string[];
  dateFields: readonly string[];
  employeeFields: readonly string[];
  customFields: readonly string[];
}

/**
 * Throws `CustomFieldDefinitionsRefused` for the first field a process uses that the build no
 * longer offers it after this load: a record type's date or employee field that is gone, or a
 * custom field it does not declare, or declares sensitive or inactive.
 */
export function checkFieldsInUse(input: {
  declared: readonly CustomField[];
  stored: readonly CustomField[];
  /** The fields a host offers processes after this load; undefined for a type no module registers. */
  offered: (recordType: string) => { dateFields: string[]; employeeFields: string[] } | undefined;
  uses: readonly ProcessFieldUses[];
  /** Every module of the build, with fields or not. */
  moduleIds: readonly string[];
}): void {
  const declaredById = new Map(input.declared.map((field) => [field.id, field]));
  const storedById = new Map(input.stored.map((field) => [field.id, field]));
  // A field of a module this start leaves out waits, with the processes using it, for its return.
  const leftOut = new Set(
    input.stored
      .filter(({ module }) => module !== SETTINGS_MODULE && !input.moduleIds.includes(module))
      .map(({ id }) => id),
  );
  for (const { processKey, recordTypes, customFields, ...used } of input.uses) {
    for (const recordType of recordTypes) {
      const offered = input.offered(recordType);
      if (!offered) continue;
      for (const kind of ["dateFields", "employeeFields"] as const) {
        const id = used[kind].find(
          (field) => !offered[kind].includes(field) && !leftOut.has(field),
        );
        if (id === undefined) continue;
        const field = declaredById.get(id) ?? storedById.get(id);
        const module = field?.module ?? id.split(".")[0]!;
        refuse(
          { module, id },
          !field
            ? `is used by process ${processKey} but no module declares it`
            : declaredById.get(id)?.sensitive
              ? `is sensitive, so process ${processKey} cannot use it`
              : declaredById.get(id)?.active
                ? `is used by process ${processKey} on ${recordType}, which does not offer it`
                : `must stay active while process ${processKey} uses it`,
        );
      }
    }
    for (const id of customFields.filter((field) => !leftOut.has(field))) {
      const problem = customFieldProblem(id, processKey, declaredById, storedById);
      if (problem) refuse(problem, problem.reason);
    }
  }
}

/** The custom field a process uses that the build would not offer it, with the reason, or null. */
function customFieldProblem(
  id: string,
  processKey: string,
  declaredById: ReadonlyMap<string, CustomField>,
  storedById: ReadonlyMap<string, CustomField>,
): { module: string; id: string; reason: string } | null {
  const declaredField = declaredById.get(id);
  const field = declaredField ?? storedById.get(id);
  const module = field?.module ?? id.split(".")[0]!;
  // The Settings path refuses a change to a field a process uses, at the time of that change.
  if (module === SETTINGS_MODULE) return null;
  if (!field) {
    return { module, id, reason: `is used by process ${processKey} but no module declares it` };
  }
  if (declaredField?.sensitive) {
    return { module, id, reason: `is sensitive, so process ${processKey} cannot use it` };
  }
  if (!declaredField?.active) {
    return { module, id, reason: `must stay active while process ${processKey} uses it` };
  }
  return null;
}

function refuse({ module, id }: Pick<CustomField, "module" | "id">, reason: string): never {
  throw new CustomFieldDefinitionsRefused(module, id, refusal(module, id, reason).message);
}
