import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** The code a person has as a supplier in the company's accounts. */
const SUPPLIER_CODE = "expenses.supplierCode";

/** The number payroll knows a person by. */
export const PAYROLL_NUMBER = "expenses.payrollNumber";

/** What the export formats need to know about a person, on their People page. */
export const PERSON_FIELDS: readonly CustomFieldDeclaration[] = [
  { id: SUPPLIER_CODE, on: "Employee", type: "text", label: "Supplier code", position: 1 },
  {
    id: PAYROLL_NUMBER,
    on: "Employee",
    type: "text",
    label: "Payroll number",
    position: 2,
    sensitive: true,
  },
];

/** The people's supplier codes the caller may read, by employee id; missing when unset. */
export function readSupplierCodes(records: Records, ctx: SecurityContext, ids: readonly string[]) {
  return readTexts(records, ctx, ids, SUPPLIER_CODE);
}

/** The people's payroll numbers the caller may read, by employee id; missing when unset or hidden. */
export function readPayrollNumbers(records: Records, ctx: SecurityContext, ids: readonly string[]) {
  return readTexts(records, ctx, ids, PAYROLL_NUMBER);
}

async function readTexts(
  records: Records,
  ctx: SecurityContext,
  ids: readonly string[],
  field: string,
): Promise<Map<string, string>> {
  const people = await records.readCustomFields(ctx, "employee", ids);
  return new Map(
    [...people].flatMap(([id, fields]) => {
      const value = fields[field];
      const text = typeof value === "string" ? value.trim() : "";
      return text ? [[id, text] as const] : [];
    }),
  );
}
