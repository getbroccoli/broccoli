import type { FieldDescription } from "@getbroccoli/sdk/records";

/** Why a field cannot be drawn or ordered, or null when it can. */
export function fieldProblem(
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
    return `has default ${field.default}, which is not one of its option ids`;
  }
  if (field.currency !== undefined && field.kind !== "number") {
    return "has currency, which only a number field has";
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
