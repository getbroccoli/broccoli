import {
  ADMIN,
  EXAMPLE_FIELDS,
  EXAMPLE_GRANTS,
  adminWith,
  expect,
  readSelf,
  salary,
  salaryRead,
  salaryServices,
  signedIn,
  test,
} from "#test/support";

const salaryFilter = { fields: [{ field: salary.fieldId, equalsJson: salary.valueJson }] };
const salaryOrder = { field: "CUSTOM_FIELD", customFieldId: salary.fieldId } as const;

test("a wildcard admin sees only ordinary employee list fields", async ({ orm }) => {
  const { customFields } = await salaryServices(orm);

  const fields = await customFields.readableCustomFields(ADMIN, "employee", "all");

  expect(fields.map(({ id }) => id)).toEqual(
    EXAMPLE_FIELDS.filter(({ on }) => on === "Employee").map(({ id }) => id),
  );
});

test.for([
  {
    operation: "filtering",
    args: { filter: salaryFilter },
    field: `filter.${salary.fieldId}`,
    code: "not_filterable",
  },
  {
    operation: "sorting",
    args: { orderBy: salaryOrder },
    field: "orderBy.customFieldId",
    code: "not_found",
  },
])("refuses $operation by salary for a wildcard admin", async ({ args, field, code }, { orm }) => {
  const { employees } = await salaryServices(orm);

  await expect(employees.listEmployees(ADMIN, args)).rejects.toMatchObject(
    invalidInput(field, code),
  );
});

test("an admin with an all-scope salary read grant sees the salary list field", async ({ orm }) => {
  const { customFields } = await salaryServices(orm);

  const fields = await customFields.readableCustomFields(
    adminWith(orm, salaryRead),
    "employee",
    "all",
  );

  expect(fields.map(({ id }) => id)).toContain(salary.fieldId);
});

test("an admin with an all-scope salary read grant filters by salary", async ({ orm, seed }) => {
  const { employees, writer } = await salaryServices(orm);
  const holder = await seed.employee();
  await seed.employee();
  await employees.updateEmployee(writer, { id: holder.id, fields: [salary] });

  const page = await employees.listEmployees(adminWith(orm, salaryRead), { filter: salaryFilter });

  expect(page.edges.map(({ node }) => node.id)).toEqual([holder.id]);
});

test("an admin with an all-scope salary read grant sorts by salary with empty values last", async ({
  orm,
  seed,
}) => {
  const { employees, writer } = await salaryServices(orm);
  const low = await seed.employee({ firstName: "Zoe" });
  const high = await seed.employee({ firstName: "Ben" });
  const empty = await seed.employee({ firstName: "Ada" });
  await employees.updateEmployee(writer, { id: high.id, fields: [salary] });
  await employees.updateEmployee(writer, { id: low.id, fields: [{ ...salary, valueJson: 45000 }] });

  const page = await employees.listEmployees(adminWith(orm, salaryRead), { orderBy: salaryOrder });

  expect(page.edges.map(({ node }) => node.id)).toEqual([low.id, high.id, empty.id]);
});

test("refuses salary filtering for a self-only reader who can read their own salary", async ({
  orm,
  seed,
}) => {
  const { customFields, employees, writer } = await salaryServices(orm);
  const { id } = await seed.employee();
  await employees.updateEmployee(writer, { id, fields: [salary] });
  const self = signedIn(orm, { employeeId: id, grants: [readSelf] });
  const values = await customFields.readValues(self, "employee", [id]);
  expect(values.get(id)?.find(({ field }) => field.id === salary.fieldId)?.value).toBe(
    salary.valueJson,
  );

  await expect(employees.listEmployees(self, { filter: salaryFilter })).rejects.toMatchObject(
    invalidInput(`filter.${salary.fieldId}`, "not_filterable"),
  );
});

test("a manager with a named reports grant finds only matching reports by salary", async ({
  orm,
  seed,
}) => {
  const { employees, writer } = await salaryServices(orm);
  const manager = await seed.employee();
  const report = await seed.employee();
  const otherReport = await seed.employee();
  const peer = await seed.employee();
  await seed.manager(report.id, manager.id);
  await seed.manager(otherReport.id, manager.id);
  for (const { id } of [report, peer])
    await employees.updateEmployee(writer, { id, fields: [salary] });
  const ctx = signedIn(orm, { employeeId: manager.id, grants: [EXAMPLE_GRANTS[1]!] });

  const page = await employees.listEmployees(ctx, { filter: salaryFilter });

  expect(page.edges.map(({ node }) => node.id)).toEqual([report.id]);
});

test("a named reports grant leaves salary out of all-scope list fields", async ({ orm, seed }) => {
  const { customFields } = await salaryServices(orm);
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const ctx = signedIn(orm, { employeeId: manager.id, grants: [EXAMPLE_GRANTS[1]!] });

  const fields = await customFields.readableCustomFields(ctx, "employee", "all");

  expect(fields.map(({ id }) => id)).not.toContain(salary.fieldId);
});

function invalidInput(field: string, code: string) {
  return {
    code: "INVALID_INPUT",
    message: "The input is invalid.",
    fieldErrors: [{ field, code }],
  };
}
