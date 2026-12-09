import { actingAs, assembleProfiles, employeeServices } from "@getbroccoli/api/testing";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { queryCounter } from "@getbroccoli/sdk/testing";

import {
  ADMIN,
  EXAMPLE_FIELDS,
  EXAMPLE_GRANTS,
  EXAMPLE_SALARY,
  SALARY_READ_SELF,
  adminWith,
  salaryServices,
  salary,
  salaryRead,
  readSelf,
  expect,
  loadedExampleFields,
  signedIn,
  test,
} from "#test/support";

test("a built-in admin reads quota and cannot read salary", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const { customFields, employees, writer } = await salaryServices(orm);
  await employees.updateEmployee(writer, { id, fields: [quota, salary] });

  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;

  expect(values.find(({ field }) => field.id === quota.fieldId)?.value).toBe(quota.valueJson);
  expect(values.map(({ field }) => field.id)).not.toContain(salary.fieldId);
});

test("an admin with a named update grant saves salary and a named read grant reads it", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { customFields, employees, writer } = await salaryServices(orm);

  await employees.updateEmployee(writer, { id, fields: [salary] });

  const values = (await customFields.readValues(adminWith(orm, salaryRead), "employee", [id])).get(
    id,
  )!;
  expect(values.find(({ field }) => field.id === salary.fieldId)?.value).toBe(salary.valueJson);
});

test("a self reader sees their own salary only", async ({ orm, seed }) => {
  const own = await seed.employee();
  const colleague = await seed.employee();
  const { customFields, employees, writer } = await salaryServices(orm);
  for (const { id } of [own, colleague])
    await employees.updateEmployee(writer, { id, fields: [salary] });
  const ctx = signedIn(orm, { employeeId: own.id, grants: [readSelf] });

  const values = await customFields.readValues(ctx, "employee", [own.id, colleague.id]);

  expect(values.get(own.id)!.find(({ field }) => field.id === salary.fieldId)?.value).toBe(
    salary.valueJson,
  );
  expect(values.get(colleague.id) ?? []).toEqual([]);
});

test("a manager acting as their report cannot read the report's salary", async ({ orm, seed }) => {
  const report = await seed.employee();
  const manager = await seed.employee();
  await seed.manager(report.id, manager.id);
  const { customFields, employees, writer } = await salaryServices(orm);
  await employees.updateEmployee(writer, { id: report.id, fields: [salary] });
  const actor = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  const ctx = actingAs(orm, { actor, employeeId: report.id });

  const values = (await customFields.readValues(ctx, "employee", [report.id])).get(report.id)!;

  expect(values.map(({ field }) => field.id)).toEqual(ordinaryIds);
});

test("acting as a report hides a salary field named by the report's self grant", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const { customFields } = await salaryServices(orm);
  const definitions = assembleProfiles(
    [{ id: "example", grants: [SALARY_READ_SELF] }],
    customFields.grantableFields(),
  );
  const actor = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  const ctx = actingAs(orm, { actor, employeeId: report.id, definitions });

  const values = await customFields.readValues(ctx, "employee", [report.id]);

  expect(values.get(report.id)!.map(({ field }) => field.id)).toEqual(ordinaryIds);
});

test("acting as a report keeps their reports grant while excluding their self grant", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  const subordinate = await seed.employee();
  await seed.manager(report.id, manager.id);
  await seed.manager(subordinate.id, report.id);
  const { customFields } = await salaryServices(orm);
  const definitions = assembleProfiles(
    [{ id: "example", grants: [...EXAMPLE_GRANTS, SALARY_READ_SELF] }],
    customFields.grantableFields(),
  );
  const actor = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  const ctx = actingAs(orm, { actor, employeeId: report.id, definitions });

  const values = await customFields.readValues(ctx, "employee", [report.id, subordinate.id]);

  expect(values.get(subordinate.id)!.map(({ field }) => field.id)).toEqual(allIds);
  expect(values.get(report.id)!.map(({ field }) => field.id)).toEqual(ordinaryIds);
});

test("a named reports grant shows a report's salary and leaves a peer's salary out", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  const peer = await seed.employee();
  await seed.manager(report.id, manager.id);
  const { customFields, employees, writer } = await salaryServices(orm);
  for (const { id } of [report, peer])
    await employees.updateEmployee(writer, { id, fields: [salary] });
  const ctx = signedIn(orm, {
    employeeId: manager.id,
    grants: [...PERMISSION_PROFILES.EMPLOYEE.grants, reportsRead],
  });

  const values = await customFields.readValues(ctx, "employee", [peer.id, report.id]);

  expect(values.get(report.id)!.find(({ field }) => field.id === salary.fieldId)?.value).toBe(
    salary.valueJson,
  );
  expect(values.get(peer.id)!.map(({ field }) => field.id)).toEqual(ordinaryIds);
});

test("refuses a built-in admin's salary edit atomically and allows quota alone", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { customFields, employees } = await salaryServices(orm);

  await expect(
    employees.updateEmployee(ADMIN, { id, fields: [quota, salary] }),
  ).rejects.toMatchObject(refusedSalary);

  expect((await employees.readEmployeeHistory(ADMIN, id, {})).edges).toEqual([]);
  const self = signedIn(orm, { employeeId: id, profiles: ["EMPLOYEE"] });
  const before = (await customFields.readValues(self, "employee", [id])).get(id)!;
  expect(before.find(({ field }) => field.id === quota.fieldId)?.value).toBeNull();
  expect(before.find(({ field }) => field.id === salary.fieldId)?.value).toBeNull();
  await employees.updateEmployee(ADMIN, { id, fields: [quota] });
  const after = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(after.find(({ field }) => field.id === quota.fieldId)?.value).toBe(quota.valueJson);
});

test("a named read grant plus ordinary wildcard writes cannot change salary", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { employees } = await salaryServices(orm);

  await expect(
    employees.updateEmployee(adminWith(orm, salaryRead), { id, fields: [salary] }),
  ).rejects.toMatchObject(refusedSalary);
});

test("a person cannot change their own salary with their built-in self grant", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { employees } = await salaryServices(orm);
  const self = signedIn(orm, { employeeId: id, profiles: ["EMPLOYEE"] });

  await expect(employees.updateEmployee(self, { id, fields: [salary] })).rejects.toMatchObject(
    refusedSalary,
  );
});

test("editable fields include salary only for a named update grant", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const { reader, writer } = await salaryServices(orm);

  for (const [ctx, expected] of [
    [ADMIN, ordinaryIds],
    [adminWith(orm, salaryRead), ordinaryIds],
    [writer, allIds],
  ] as const) {
    const access = (await reader.readAccess(ctx, "employee", [id])).get(id)!;
    expect(access.editableFields.filter((field) => field.startsWith("example.")).sort()).toEqual(
      [...expected].sort(),
    );
  }
});

test("lists active fields in position order for all records only with an all-scope salary read grant", async ({
  orm,
}) => {
  const customFields = await loadedExampleFields(orm, [
    EXAMPLE_SALARY,
    ...EXAMPLE_FIELDS,
    { ...EXAMPLE_FIELDS[0]!, id: "example.former", active: false },
  ]);
  const reports = signedIn(orm, { employeeId: null, grants: [reportsRead] });

  for (const [ctx, expected] of [
    [ADMIN, ordinaryIds],
    [reports, ordinaryIds],
    [adminWith(orm, salaryRead), allIds],
  ] as const) {
    const fields = await customFields.readableCustomFields(ctx, "employee", "all");
    expect(fields.map(({ id }) => id)).toEqual(expected);
  }
});

test("lists salary for the caller alone and omits it when the list includes a colleague", async ({
  orm,
  seed,
}) => {
  const own = await seed.employee();
  const colleague = await seed.employee();
  const self = signedIn(orm, { employeeId: own.id, grants: [readSelf] });
  const { customFields } = await salaryServices(orm);

  const ownFields = await customFields.readableCustomFields(self, "employee", [own.id]);
  const sharedFields = await customFields.readableCustomFields(self, "employee", [
    own.id,
    colleague.id,
  ]);

  expect(ownFields.map(({ id }) => id)).toEqual(allIds);
  expect(sharedFields.map(({ id }) => id)).toEqual(ordinaryIds);
});

test.for([
  { name: "no access", scope: "none" },
  { name: "an empty subject list", scope: [] },
] as const)("lists no fields for $name", async ({ scope }, { orm }) => {
  const { customFields, writer } = await salaryServices(orm);

  expect(await customFields.readableCustomFields(writer, "employee", scope)).toEqual([]);
});

test("reads salary in one query for one employee or a hundred", async ({ orm, seed }) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const counter = queryCounter(orm);
  const customFields = await loadedExampleFields(counter.orm, [...EXAMPLE_FIELDS, EXAMPLE_SALARY]);
  const ctx = adminWith(counter.orm, salaryRead);

  const one = await counter.count(() => customFields.readValues(ctx, "employee", ids.slice(0, 1)));
  const hundred = await counter.count(() => customFields.readValues(ctx, "employee", ids));

  expect(one.queries).toBe(1);
  expect(hundred.queries).toBe(1);
  expect(one.result.get(ids[0]!)!.map(({ field }) => field.id)).toEqual(allIds);
  expect(hundred.result).toEqual(new Map(ids.map((id) => [id, one.result.get(ids[0]!)])));
});

test("a linked employee reads their own and a hundred employees' fields in one query per page", async ({
  orm,
  seed,
}) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const ownId = ids[0]!;
  const counter = queryCounter(orm);
  const customFields = await loadedExampleFields(counter.orm, [...EXAMPLE_FIELDS, EXAMPLE_SALARY]);
  for (const batch of [[ownId], ids]) {
    const ctx = signedIn(counter.orm, { employeeId: ownId, profiles: ["EMPLOYEE"] });

    const { queries, result } = await counter.count(() =>
      customFields.readValues(ctx, "employee", batch),
    );

    expect.soft(queries, `${batch.length} employees`).toBe(1);
    for (const id of batch) {
      expect(result.get(id)?.map(({ field }) => field.id)).toEqual(
        id === ownId ? allIds : ordinaryIds,
      );
    }
  }
});

test("skips hidden person lookups for one employee or a hundred", async ({ orm, seed }) => {
  const counter = queryCounter(orm);
  const secretOwner = {
    ...EXAMPLE_FIELDS.find(({ id }) => id === "example.accountOwner")!,
    id: "example.secretOwner",
    label: "Secret owner",
    position: 80,
    sensitive: true,
  };
  const declarations = [...EXAMPLE_FIELDS, secretOwner];
  const customFields = await loadedExampleFields(counter.orm, declarations);
  const employees = employeeServices(orm, { customFields });
  const writer = adminWith(orm, {
    key: "example.secretOwner.update.all",
    object: "employee",
    actions: ["read", "update"],
    scope: "all",
    sensitiveFields: [secretOwner.id],
  });
  const person = await seed.employee();
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const fields = [{ fieldId: secretOwner.id, valueJson: person.id }];
  for (const id of ids) await employees.updateEmployee(writer, { id, fields });

  for (const batch of [ids.slice(0, 1), ids]) {
    const { queries, result } = await counter.count(() =>
      customFields.readValues(ADMIN, "employee", batch),
    );

    expect(queries).toBe(1);
    for (const id of batch) {
      expect(result.get(id)?.map(({ field }) => field.id)).toEqual(ordinaryIds);
    }
  }
});

const quota = { fieldId: "example.quota", valueJson: 12 };
const ordinaryIds = EXAMPLE_FIELDS.filter(({ on }) => on === "Employee").map(({ id }) => id);
const allIds = [...ordinaryIds, salary.fieldId];
const reportsRead = EXAMPLE_GRANTS[1]!;
const refusedSalary = {
  code: "FORBIDDEN",
  message: "You cannot change some of these fields.",
  fieldErrors: [{ field: salary.fieldId, code: "not_allowed" }],
};
