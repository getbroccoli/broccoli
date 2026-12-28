import { onTestFinished, vi } from "vitest";

import {
  ADMIN,
  employeeServices,
  expect,
  OWNER,
  recordsHandle,
  signedIn,
  test,
} from "#test/support";

import { employeeRecordType } from ".";

test.for(["Sam", "Priya", "an admin"])(
  "%s sees Sam's end date and its history after Sam leaves",
  async (who, { orm, seed }) => {
    onTestFinished(() => void vi.useRealTimers());
    vi.setSystemTime(new Date("2027-07-01T12:00:00Z"));
    const sam = await seed.employee({ firstName: "Sam" });
    const priya = await seed.employee({ firstName: "Priya" });
    await seed.manager(sam.id, priya.id);
    const employees = employeeServices(orm);
    await employees.updateEmployee(OWNER, { id: sam.id, endDate: "2027-06-30" });
    const ctx =
      who === "an admin"
        ? ADMIN
        : signedIn(orm, {
            employeeId: who === "Sam" ? sam.id : priya.id,
            profiles: ["EMPLOYEE"],
          });

    expect(await employees.readEndDates(ctx, [sam.id, priya.id])).toEqual(
      new Map([[sam.id, "2027-06-30"]]),
    );
    const records = recordsHandle(orm, { employee: employeeRecordType(orm) });
    const page = await records.readHistory(ctx, "employee", sam.id, {});
    expect(page.edges).toMatchObject([
      { node: { changes: [{ field: "endDate", newValue: "2027-06-30" }] } },
    ]);
  },
);

test("a colleague sees neither the date nor a line about it", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ana = await seed.employee({ firstName: "Ana" });
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: sam.id, endDate: "2027-06-30" });

  expect(await employees.readEndDates(ctx, [sam.id])).toEqual(new Map());
  const records = recordsHandle(orm, { employee: employeeRecordType(orm) });
  expect((await records.readHistory(ctx, "employee", sam.id, {})).edges).toEqual([]);
});

test("a colleague sees only the job title when the same edit sets an end date", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ana = await seed.employee({ firstName: "Ana" });
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: sam.id, jobTitle: "Lead", endDate: "2027-06-30" });

  const records = recordsHandle(orm, { employee: employeeRecordType(orm) });
  const page = await records.readHistory(ctx, "employee", sam.id, {});

  expect(page.edges).toMatchObject([
    { node: { changes: [{ field: "jobTitle", newValue: "Lead" }] } },
  ]);
});
