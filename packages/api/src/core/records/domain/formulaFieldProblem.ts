import type { FieldDescription, RecordPort } from "@getbroccoli/sdk/records";

/**
 * Why a port's formula field cannot be read, or `undefined`: its path must name one of the port's
 * link fields, then a stored field of the linked type with the same kind, `to`, options and currency; nobody edits or
 * searches it or titles a record by it, and a list filters, sorts or groups by it only through its storage's expression.
 */
export function formulaFieldProblem(
  field: FieldDescription & { formula: string },
  port: RecordPort,
  editableFields: readonly string[],
  linkedFields: (recordType: string | undefined) => readonly FieldDescription[] | undefined,
): string | undefined {
  const [linkName, targetName, ...rest] = field.formula.split(".");
  if (!linkName || !targetName || rest.length > 0) {
    return "must read a link field, a dot, then a field of the linked record";
  }
  const link = port.fields.find(
    ({ name, kind, formula }) => name === linkName && kind === "link" && formula === undefined,
  );
  if (!link) return `reads ${linkName}, which is not one of its link fields`;
  const target = linkedFields(link.to)?.find(({ name }) => name === targetName);
  if (!target) return `reads ${targetName}, which ${link.to} does not have`;
  if (target.formula !== undefined) return `reads ${targetName}, which is a formula field`;
  if (!sameShape(target, field)) {
    return `must have the kind, to, options and currency of ${link.to}'s ${targetName}`;
  }
  if (editableFields.includes(field.name)) {
    return "is a formula field, which cannot be in editableFields";
  }
  if (field.searchable) return "is a formula field, which cannot be searchable";
  // A title comes from the stored row, so a formula title would not follow the linked record.
  if (port.title === field.name) return "is a formula field, which cannot be the title";
  // A money value lists through two columns, which one expression cannot name.
  if (listedBy(field) && field.kind === "money") {
    return "is a money formula field, which a list cannot filter, sort or group by";
  }
  if (listedBy(field) && !Object.hasOwn(port.storage?.expressions ?? {}, field.name)) {
    return "filters, sorts or groups without an expression in its storage";
  }
  return undefined;
}

function listedBy({ filterable, sortable, groupable }: FieldDescription): boolean {
  return Boolean(filterable || sortable || groupable);
}

function sameShape(target: FieldDescription, field: FieldDescription): boolean {
  return (
    target.kind === field.kind &&
    target.to === field.to &&
    target.currency === field.currency &&
    JSON.stringify(target.options) === JSON.stringify(field.options)
  );
}
