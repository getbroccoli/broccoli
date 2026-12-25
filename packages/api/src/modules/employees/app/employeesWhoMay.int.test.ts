import { randomUUID } from "node:crypto";

import { addDays, todayInUtc } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  employeesHandle,
  expect,
  seedEmploymentEnd,
  test,
  testTransactor,
  type TestSeed,
} from "#test/support";

test("names the people whose profiles let them change an employee's record", async ({
  orm,
  seed,
}) => {
  const editor = await profileEditing(seed);
  const mia = await seed.employee();
  const lena = await person(seed, "Lena", [editor]);
  const noor = await person(seed, "Noor", ["ADMIN"]);
  await person(seed, "Sam", []);

  expect(await whoMayUpdate(orm, [mia.id])).toEqual({ [mia.id]: [lena.id, noor.id] });
});

test("counts a profile that reaches only a manager's reports for those reports alone", async ({
  orm,
  seed,
}) => {
  const editor = await profileEditing(seed, "direct_reports");
  const rachel = await person(seed, "Rachel", [editor]);
  const report = await seed.employee();
  const other = await seed.employee();
  await seed.manager(report.id, rachel.id);

  expect(await whoMayUpdate(orm, [report.id, other.id])).toEqual({
    [report.id]: [rachel.id],
    [other.id]: [],
  });
});

test("leaves out people who left, and keeps those who are only leaving", async ({ orm, seed }) => {
  const mia = await seed.employee();
  const today = todayInUtc();
  const left = await person(seed, "Lena", ["ADMIN"]);
  const leaving = await person(seed, "Noor", ["ADMIN"]);
  await seedEmploymentEnd(orm, left.id, addDays(today, -1));
  await seedEmploymentEnd(orm, leaving.id, today);

  expect(await whoMayUpdate(orm, [mia.id])).toEqual({ [mia.id]: [leaving.id] });
});

test("leaves out a holder of a switched-off profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ active: false, grants: [EDITS_EVERYONE] });
  const mia = await seed.employee();
  await person(seed, "Lena", [key]);

  expect(await whoMayUpdate(orm, [mia.id])).toEqual({ [mia.id]: [] });
});

const EDITS_EVERYONE = {
  key: "edit",
  object: "employee",
  scope: "all",
  actions: ["update"],
  fields: "*",
} as const;

async function profileEditing(seed: TestSeed, scope: "all" | "direct_reports" = "all") {
  const { key } = await seed.permissionProfile({ grants: [{ ...EDITS_EVERYONE, scope }] });
  return key;
}

/** Someone who can sign in and holds these profiles. */
async function person(seed: TestSeed, firstName: string, permissionProfiles: string[]) {
  const user = await seed.user({ email: `${randomUUID()}@example.com`, permissionProfiles });
  return seed.employee({ firstName, lastName: "Example", userId: user.id });
}

async function whoMayUpdate(orm: Orm, employeeIds: string[]) {
  const found = await testTransactor(orm)((tx) =>
    employeesHandle(orm)
      .trusted(tx)
      .readWhoMay({ object: "employee", action: "update", employeeIds }),
  );
  return Object.fromEntries([...found].map(([id, people]) => [id, people.map((one) => one.id)]));
}
