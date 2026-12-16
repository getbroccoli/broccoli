import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import {
  isAvailable,
  operatorsOf,
  type FilterChip,
  type FilterField,
  type FilterOperator,
} from "@getbroccoli/web-sdk/ui";

/** A view's conditions split into the chips its filter bar can show and those left hidden. */
export function viewChipsOf(
  filter: readonly RecordListFilter[],
  fields: readonly FilterField[],
): { chips: FilterChip[]; hidden: RecordListFilter[] } {
  const chips: FilterChip[] = [];
  const hidden: RecordListFilter[] = [];
  for (const condition of filter) {
    const field = fields.find(({ name }) => name === condition.field);
    const raw = chipOf(condition, field);
    const chip = raw && normalizeChip(raw, field);
    if (chip && isAvailable(chip, fields)) chips.push(chip);
    else hidden.push(condition);
  }
  return { chips, hidden };
}

function normalizeChip(chip: FilterChip, field: FilterField | undefined): FilterChip {
  if (field?.kind !== "labels") return chip;
  return { ...chip, value: lowerLabelIds(chip.value) };
}

function lowerLabelIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(lowerLabelIds);
  return typeof value === "string" && LABEL_ID.test(value) ? value.toLowerCase() : value;
}

const LABEL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The chip that sends a condition, as the field's bar offers it, or none when it has no such chip. */
function chipOf(condition: RecordListFilter, field: FilterField | undefined): FilterChip | null {
  if (!field) return null;
  const { field: name } = condition;
  const offered = operatorsOf(field.kind);
  switch (keysOf(condition)) {
    case "contains":
      return { field: name, operator: "contains", value: condition.contains };
    case "equals":
      return oneValueChip(offered, name, condition.equals);
    case "in":
      return manyValuesChip(offered, name, condition.in ?? []);
    case "notIn":
      return noneValuesChip(offered, name, condition.notIn ?? []);
    case "isMe":
      return { field: name, operator: "isMe", value: null };
    case "from,to":
      return { field: name, operator: "between", value: [condition.from, condition.to] };
    case "from":
      return { field: name, operator: "atLeast", value: condition.from };
    case "to":
      return { field: name, operator: "atMost", value: condition.to };
    case "isEmpty":
      return { field: name, operator: condition.isEmpty ? "isEmpty" : "isNotEmpty", value: null };
    default:
      return null;
  }
}

/** The condition's operators, sorted, so two operators on one field read as one unfamiliar key. */
function keysOf(condition: RecordListFilter): string {
  const keys = Object.keys(condition).filter(
    (key) => key !== "field" && condition[key as keyof RecordListFilter] !== undefined,
  );
  return keys.sort().join(",");
}

/** Equality as the field's chips take it: one value, or a list holding that one. */
function oneValueChip(
  offered: readonly FilterOperator[],
  field: string,
  value: unknown,
): FilterChip | null {
  if (offered.includes("is")) return { field, operator: "is", value };
  if (offered.includes("isAnyOf")) return { field, operator: "isAnyOf", value: [value] };
  return null;
}

/** Several values as the field's chips take them, one by one or as a list; no value is no chip. */
function manyValuesChip(
  offered: readonly FilterOperator[],
  field: string,
  values: readonly unknown[],
): FilterChip | null {
  if (values.length === 0) return null;
  if (offered.includes("isAnyOf")) return { field, operator: "isAnyOf", value: [...values] };
  if (values.length === 1 && offered.includes("is"))
    return { field, operator: "is", value: values[0] };
  return null;
}

/** Several excluded values as the field's chips take them; an empty list still shows its chip. */
function noneValuesChip(
  offered: readonly FilterOperator[],
  field: string,
  values: readonly unknown[],
): FilterChip | null {
  if (offered.includes("notAnyOf")) return { field, operator: "notAnyOf", value: [...values] };
  return null;
}
