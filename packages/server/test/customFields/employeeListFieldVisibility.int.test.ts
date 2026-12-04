import {
  ADMIN,
  employeesWithFields,
  EXAMPLE_FIELDS,
  expect,
  loadedExampleFields,
  reportsReader,
  restrictedFields,
  setValue,
  test,
} from "#test/support";

test("returns only matching reports to a manager filtering by territory", async ({ orm, seed }) => {
  const employees = await employeesWithFields(orm);
  const manager = await seed.employee();
  const report = await seed.employee();
  const otherReport = await seed.employee();
  const outsider = await seed.employee();
  await seed.manager(report.id, manager.id);
  await seed.manager(otherReport.id, manager.id);
  for (const id of [report.id, outsider.id])
    await setValue(employees, id, "example.territory", "north");
  const ctx = reportsReader(orm, manager.id);

  const page = await employees.listEmployees(ctx, {
    filter: { fields: [{ fieldId: "example.territory", equalsJson: "north" }] },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([report.id]);
});

test("lists active non-sensitive employee fields in position order", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm, restrictedFields.toReversed());

  const fields = await customFields.readableCustomFields(ADMIN, "employee", "all");

  expect(fields.map((field) => field.id)).toEqual(
    EXAMPLE_FIELDS.filter((field) => field.on === "Employee").map((field) => field.id),
  );
});

test("lists no employee fields for an empty read scope", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);

  expect(await customFields.readableCustomFields(ADMIN, "employee", "none")).toEqual([]);
});
