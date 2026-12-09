import { actingAs, assembleProfiles } from "@getbroccoli/api/testing";
import { queryCounter } from "@getbroccoli/sdk/testing";
import { type Grant, PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import {
  EXAMPLE_GRANTS,
  EXAMPLE_SALARY,
  expect,
  OWNER,
  salary,
  salaryServices,
  signedIn,
  test,
} from "#test/support";

test("a built-in employee read costs no reporting-line query with a module grant on reports", async ({
  orm,
  seed,
}) => {
  const caller = await seed.employee();
  const colleague = await seed.employee();
  const counter = queryCounter(orm);
  const { customFields } = await salaryServices(counter.orm);
  const definitions = assembleProfiles(
    [{ id: "example", grants: EXAMPLE_GRANTS }],
    customFields.grantableFields(),
  );
  const builtin = signedIn(counter.orm, { employeeId: caller.id, profiles: ["EMPLOYEE"] });
  const extended = signedIn(counter.orm, {
    employeeId: caller.id,
    grants: definitions.EMPLOYEE.grants,
  });

  const baseline = await counter.count(() =>
    builtin.requireInScope("employee", "read", colleague.id),
  );
  const withModule = await counter.count(() =>
    extended.requireInScope("employee", "read", colleague.id),
  );

  expect(baseline.queries).toBe(0);
  expect(withModule.queries).toBe(baseline.queries);
});

test("refuses a report-scoped salary write once the report has moved to another manager", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const { employees, customFields } = await salaryServices(orm);
  const ctx = signedIn(orm, {
    employeeId: manager.id,
    grants: [...PERMISSION_PROFILES.EMPLOYEE.grants, reportsSalaryUpdate],
  });
  const sensitiveFields = [EXAMPLE_SALARY.id];
  await ctx.requireWrite("employee", [report.id], sensitiveFields, { sensitiveFields });
  await seed.manager(report.id, null);

  await expect(
    employees.updateEmployee(ctx, { id: report.id, fields: [salary] }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  const values = await customFields.readValues(
    signedIn(orm, { employeeId: report.id, profiles: ["EMPLOYEE"] }),
    "employee",
    [report.id],
  );
  expect(
    values.get(report.id)!.find(({ field }) => field.id === EXAMPLE_SALARY.id)?.value,
  ).toBeNull();
});

test("refuses a manager's job title change once the report has moved to another manager", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const { employees } = await salaryServices(orm);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  await ctx.requireWrite("employee", [report.id], ["jobTitle"]);
  await seed.manager(report.id, null);

  await expect(
    employees.updateEmployee(ctx, { id: report.id, jobTitle: "Director" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect((await employees.readEmployee(OWNER, report.id))?.jobTitle).toBe(report.jobTitle);
});

test("a linked admin's ordinary write costs no reporting-line query", async ({ orm, seed }) => {
  const admin = await seed.employee();
  const colleague = await seed.employee();
  const counter = queryCounter(orm);
  const ctx = signedIn(counter.orm, { employeeId: admin.id, profiles: ["EMPLOYEE", "ADMIN"] });

  const { queries } = await counter.count(() =>
    ctx.requireWrite("employee", [colleague.id], ["jobTitle"]),
  );

  expect(queries).toBe(0);
});

test("refuses an acting write once the acted-as report has moved away from the actor", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const lead = await seed.employee();
  const member = await seed.employee();
  await seed.manager(lead.id, manager.id);
  await seed.manager(member.id, lead.id);
  const { employees } = await salaryServices(orm);
  const actor = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
  const ctx = actingAs(orm, { actor, employeeId: lead.id });
  await ctx.requireWrite("employee", [member.id], ["jobTitle"]);
  await seed.manager(lead.id, null);

  await expect(
    employees.updateEmployee(ctx, { id: member.id, jobTitle: "Director" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect((await employees.readEmployee(OWNER, member.id))?.jobTitle).toBe(member.jobTitle);
});

test("hides a former report's salary later in the request once a write found them moved", async ({
  orm,
  seed,
}) => {
  const manager = await seed.employee();
  const report = await seed.employee();
  await seed.manager(report.id, manager.id);
  const { employees, customFields, writer } = await salaryServices(orm);
  await employees.updateEmployee(writer, { id: report.id, fields: [salary] });
  const ctx = signedIn(orm, {
    employeeId: manager.id,
    grants: [...PERMISSION_PROFILES.ADMIN.grants, EXAMPLE_GRANTS[1]!],
  });
  const salaryOf = async () =>
    (await customFields.readValues(ctx, "employee", [report.id]))
      .get(report.id)!
      .find(({ field }) => field.id === EXAMPLE_SALARY.id)?.value;
  expect(await salaryOf()).toBe(salary.valueJson);
  await seed.manager(report.id, null);

  await employees.updateEmployee(ctx, { id: report.id, jobTitle: "Director" });

  expect(await salaryOf()).toBeUndefined();
});

const reportsSalaryUpdate: Grant = {
  key: "example.salary.update.reports",
  object: "employee",
  actions: ["read", "update"],
  scope: "all_reports",
  sensitiveFields: [EXAMPLE_SALARY.id],
};
