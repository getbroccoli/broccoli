import { assembleProfiles } from "@broccoli/api/testing";
import { queryCounter } from "@broccoli/sdk/testing";
import { type Grant, PERMISSION_PROFILES } from "@broccoli/sdk/security";
import {
  EXAMPLE_GRANTS,
  EXAMPLE_SALARY,
  expect,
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

const reportsSalaryUpdate: Grant = {
  key: "example.salary.update.reports",
  object: "employee",
  actions: ["read", "update"],
  scope: "all_reports",
  sensitiveFields: [EXAMPLE_SALARY.id],
};
