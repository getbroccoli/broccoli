import { parseCurrencyCode } from "@getbroccoli/sdk/money";
import type { FieldDescription, FieldKind } from "@getbroccoli/sdk/records";

// A module is plain JavaScript at run time, so a kind outside the type can still arrive.
const KINDS: Record<FieldKind, true> = {
  text: true,
  number: true,
  money: true,
  date: true,
  datetime: true,
  boolean: true,
  choice: true,
  person: true,
  people: true,
  link: true,
  markdown: true,
  labels: true,
};

/** An ISO 4217 code as the browser formats it: `Intl.NumberFormat` refuses any other currency. */
const CURRENCY_CODE = /^[A-Z]{3}$/;

/** Why a field cannot be drawn or ordered, or null when it can. */
export function fieldProblem(
  field: FieldDescription,
  reaches: (to: string | undefined) => boolean,
): string | null {
  if (!Object.hasOwn(KINDS, field.kind)) return `has kind ${field.kind}, which is not a field kind`;
  const propertyProblem = propertyProblemOf(field);
  if (propertyProblem) return propertyProblem;
  const flagProblem = flagProblemOf(field);
  if (flagProblem) return flagProblem;
  if (field.kind === "link" && !reaches(field.to)) {
    return "must link to a record type with a port of core, this module or one it depends on";
  }
  return null;
}

/** Why a field has a prop its kind does not take, or null when its props fit its kind. */
function propertyProblemOf(field: FieldDescription): string | null {
  if (field.options && field.kind !== "choice") {
    return "has options, which only a choice field has";
  }
  if (field.required && field.kind === "choice" && !field.options?.length) {
    return "is required, which needs options";
  }
  if (field.required && field.kind === "datetime") {
    return "is required, which a date-time field cannot be";
  }
  if (field.default !== undefined && field.kind !== "choice") {
    return "has a default, which only a choice field has";
  }
  if (field.default !== undefined && !field.options?.some(({ id }) => id === field.default)) {
    return `has default ${field.default}, which is not one of its option ids`;
  }
  if (field.currency !== undefined && field.kind !== "number" && field.kind !== "money") {
    return "has currency, which only a number or money field has";
  }
  if (
    field.kind === "number" &&
    field.currency !== undefined &&
    !CURRENCY_CODE.test(field.currency)
  ) {
    return `has currency ${field.currency}, which is not three uppercase letters`;
  }
  if (
    field.kind === "money" &&
    field.currency !== undefined &&
    field.currency !== "company" &&
    parseCurrencyCode(field.currency) === null
  ) {
    return `has currency ${field.currency}, which is not a supported currency`;
  }
  if (field.to !== undefined && field.kind !== "link") {
    return "has to, which only a link field has";
  }
  if (field.pastTone !== undefined && field.kind !== "date") {
    return "has pastTone, which only a date field has";
  }
  if (field.pastTone !== undefined && !isNegativePastTone(field.pastTone)) {
    return `has pastTone ${field.pastTone}, which is not NEGATIVE`;
  }
  return limitProblem(field) ?? optionIconProblem(field);
}

/** Why a field's limits do not fit its kind or each other, or null when they do. */
function limitProblem({ kind, maxLength, min, max, integer }: FieldDescription): string | null {
  if (maxLength !== undefined && kind !== "text" && kind !== "markdown") {
    return "has maxLength, which only a text or markdown field has";
  }
  if (maxLength !== undefined && !(Number.isInteger(maxLength) && maxLength > 0)) {
    return `has maxLength ${maxLength}, which is not a whole number above 0`;
  }
  if (integer !== undefined && kind !== "number") {
    return "has integer, which only a number field has";
  }
  if (min === undefined && max === undefined) return null;
  if (kind !== "number" && kind !== "money") {
    return "has min or max, which only a number or money field has";
  }
  const limits = [min, max].filter((limit) => limit !== undefined);
  if (!limits.every(kind === "money" ? Number.isInteger : Number.isFinite)) {
    return `has a limit which is not a ${kind === "money" ? "whole " : ""}number`;
  }
  if (min !== undefined && max !== undefined && min > max) {
    return `has min ${min}, which is above its max ${max}`;
  }
  return null;
}

/** A Phosphor React component name, such as `Laptop` or `CalendarBlank`. */
const PHOSPHOR_ICON_NAME = /^[A-Z][A-Za-z0-9]{0,40}$/;

/** Whether the tone is the one red past date. A module's plain JavaScript can pass another. */
function isNegativePastTone(tone: string): boolean {
  return tone === "NEGATIVE";
}

/** Why a choice option's icon cannot be drawn, or null when every icon is a Phosphor name. */
function optionIconProblem(field: FieldDescription): string | null {
  for (const option of field.options ?? []) {
    if (option.icon !== undefined && !PHOSPHOR_ICON_NAME.test(option.icon)) {
      return `has option ${option.id} with icon ${option.icon}, which is not a Phosphor name`;
    }
  }
  return null;
}

/** Why a field has a flag its kind cannot be, or null when its flags are allowed. */
function flagProblemOf(field: FieldDescription): string | null {
  if (field.searchable && field.kind !== "text" && field.kind !== "markdown") {
    return "is searchable, which only a text or markdown field can be";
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
  if (field.sortable && field.kind === "labels")
    return "is sortable, which a labels field cannot be";
  if (field.filterable && field.kind === "datetime") {
    return "is filterable, which a date-time field cannot be";
  }
  if (field.groupable && !(field.filterable && GROUPABLE_KINDS.includes(field.kind))) {
    return "is groupable, which only a filterable choice, person or boolean field can be";
  }
  return null;
}

/** The kinds whose values a list groups its records by. */
const GROUPABLE_KINDS: readonly FieldKind[] = ["choice", "person", "boolean"];
