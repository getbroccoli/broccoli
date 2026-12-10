import type { FieldError } from "@getbroccoli/sdk";
import type { CustomFieldType } from "@getbroccoli/sdk/customFields";

/** The id of a field an admin adds in Settings: its label in camel case under `custom`, numbered past the taken ids. */
export function settingsFieldId(label: string, takenIds: readonly string[]): string {
  const name = camelCase(label);
  const taken = new Set(takenIds);
  return hasLetter(name)
    ? uniqueId(`custom.${name}`, taken)
    : firstFreeNumber((number) => `custom.field${number}`, taken);
}

/** The ids of a choice's options in label order: each label in camel case, numbered past the taken ids and earlier labels. */
export function optionIds(labels: readonly string[], takenIds: readonly string[]): string[] {
  const taken = new Set(takenIds);
  return labels.map((label) => {
    const name = camelCase(label);
    const id = hasLetter(name)
      ? uniqueId(name, taken)
      : firstFreeNumber((number) => `option${number}`, taken);
    taken.add(id);
    return id;
  });
}

/** Every rule a field added in Settings must pass, its option labels under the same label rules; `otherLabels` are the record type's other fields, the field itself left out. */
export function settingsFieldErrors(
  field: {
    type: CustomFieldType;
    label: string;
    options: readonly { label: string; active: boolean }[];
  },
  otherLabels: readonly string[],
): FieldError[] {
  const errors = labelErrors(field.label, otherLabels);
  if (field.type !== "choice") {
    return field.options.length > 0 ? [...errors, OPTIONS_INVALID] : errors;
  }
  return [...errors, ...optionErrors(field.options)];
}

/** The refusal of a field past the 100th on one record type. */
export function settingsFieldLimitErrors(settingsFieldCount: number): FieldError[] {
  return settingsFieldCount >= FIELD_LIMIT ? [RECORD_TYPE_TOO_MANY] : [];
}

/** The position of a record type's next field: 10 after its highest. */
export function nextPosition(positions: readonly number[]): number {
  return positions.reduce((highest, position) => Math.max(highest, position), 0) + 10;
}

const FIELD_LIMIT = 100;
const OPTION_LIMIT = 100;

/** The declaration schema leaves label length to Settings, because the start never fails over a label. */
const LABEL_LIMIT = 80;

const OPTIONS_INVALID: FieldError = { field: "options", code: "invalid" };
const OPTIONS_TOO_MANY: FieldError = { field: "options", code: "too_many" };
const OPTIONS_TOO_LONG: FieldError = { field: "options", code: "too_long" };
const OPTIONS_TAKEN: FieldError = { field: "options", code: "taken" };
const OPTIONS_REQUIRED: FieldError = { field: "options", code: "required" };
const RECORD_TYPE_TOO_MANY: FieldError = { field: "recordType", code: "too_many" };

/** The choice's own rules: its count, its labels' rules and at least one option active. */
function optionErrors(options: readonly { label: string; active: boolean }[]): FieldError[] {
  const labels = options.map(({ label }) => label.trim());
  const errors: FieldError[] = [];
  if (labels.length > OPTION_LIMIT) errors.push(OPTIONS_TOO_MANY);
  if (labels.includes("") || !options.some(({ active }) => active)) errors.push(OPTIONS_REQUIRED);
  if (labels.some((label) => label.length > LABEL_LIMIT)) errors.push(OPTIONS_TOO_LONG);
  if (labels.some((label) => label.includes("\u0000"))) errors.push(OPTIONS_INVALID);
  if (hasRepeatedLabel(labels)) errors.push(OPTIONS_TAKEN);
  return errors;
}

function labelErrors(rawLabel: string, otherLabels: readonly string[]): FieldError[] {
  const label = rawLabel.trim();
  if (!label) return [{ field: "label", code: "required" }];
  if (label.length > LABEL_LIMIT) return [{ field: "label", code: "too_long" }];
  if (label.includes("\u0000")) return [{ field: "label", code: "invalid" }];
  if (otherLabels.some((other) => sameLabel(other, label))) {
    return [{ field: "label", code: "taken" }];
  }
  return [];
}

function sameLabel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.toLowerCase();
}

function hasRepeatedLabel(labels: readonly string[]): boolean {
  return new Set(labels.map((label) => label.toLowerCase())).size < labels.length;
}

/** A label's words in camel case: split on anything but a letter or digit, the first word lowercase. */
function camelCase(label: string): string {
  const [first = "", ...rest] = label.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return (
    first.toLowerCase() +
    rest.map((word) => word[0]!.toUpperCase() + word.slice(1).toLowerCase()).join("")
  );
}

function hasLetter(name: string): boolean {
  return /[A-Za-z]/.test(name);
}

/** `base`, or `base2`, `base3`… past the ids already taken. */
function uniqueId(base: string, taken: ReadonlySet<string>): string {
  let id = base;
  for (let number = 2; taken.has(id); number++) id = `${base}${number}`;
  return id;
}

function firstFreeNumber(idAt: (number: number) => string, taken: ReadonlySet<string>): string {
  let number = 1;
  while (taken.has(idAt(number))) number++;
  return idAt(number);
}
