import { sql } from "@getbroccoli/sdk/db";

import { expect, test } from "#test/support";

test("seeds the nine employee and two company categories with their sensitive flags and approval keys", async ({
  orm,
}) => {
  const { rows } = await orm.execute(sql`
    select key, name, kind, sensitive, approval_process_key, position
    from document_categories order by position`);

  expect(rows).toEqual([
    row("contract", "Contract", "EMPLOYEE_DOCUMENTS", false, null, 1),
    row("right_to_work", "Right to work", "EMPLOYEE_DOCUMENTS", true, null, 2),
    row("identity", "Identity", "EMPLOYEE_DOCUMENTS", true, null, 3),
    row("payslips", "Payslips", "EMPLOYEE_DOCUMENTS", false, null, 4),
    row("fit_notes", "Fit notes", "EMPLOYEE_DOCUMENTS", true, null, 5),
    row(
      "certificates",
      "Certificates and training",
      "EMPLOYEE_DOCUMENTS",
      false,
      "manager_approval",
      6,
    ),
    row("performance_review", "Performance review", "EMPLOYEE_DOCUMENTS", false, null, 7),
    row("disciplinary", "Disciplinary and grievance", "EMPLOYEE_DOCUMENTS", true, null, 8),
    row("other", "Other", "EMPLOYEE_DOCUMENTS", false, null, 9),
    row("policies", "Policies", "COMPANY_DOCUMENTS", false, null, 10),
    row("handbook", "Handbook", "COMPANY_DOCUMENTS", false, null, 11),
  ]);
});

function row(
  key: string,
  name: string,
  kind: string,
  sensitive: boolean,
  approvalProcessKey: string | null,
  position: number,
) {
  return { key, name, kind, sensitive, approval_process_key: approvalProcessKey, position };
}
