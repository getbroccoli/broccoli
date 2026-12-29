import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import { sql } from "@getbroccoli/sdk/db";

import { ADMIN, customFieldsService, expect, test } from "#test/support";
import { recordCustomFields } from "./recordCustomFields";

const PAYROLL_NUMBER: CustomFieldDeclaration = {
  id: "example.payrollNumber",
  on: "Employee",
  type: "text",
  label: "Payroll number",
  position: 10,
  sensitive: true,
};
const SUPPLIER_CODE: CustomFieldDeclaration = {
  id: "example.supplierCode",
  on: "Employee",
  type: "text",
  label: "Supplier code",
  position: 20,
};

test("reads custom fields by name, without those the caller may not read", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee();
  const saved = { [PAYROLL_NUMBER.id]: "0042", [SUPPLIER_CODE.id]: "PATEL01" };
  await orm.execute(sql`update employees set fields = ${JSON.stringify(saved)}::jsonb`);
  const customFields = customFieldsService(orm, [
    { id: "example", fields: [PAYROLL_NUMBER, SUPPLIER_CODE] },
  ]);
  await customFields.load();
  const { readCustomFields } = recordCustomFields(() => customFields);

  expect(await readCustomFields(ADMIN, "employee", [sam.id])).toEqual(
    new Map([[sam.id, { [SUPPLIER_CODE.id]: "PATEL01" }]]),
  );
});
