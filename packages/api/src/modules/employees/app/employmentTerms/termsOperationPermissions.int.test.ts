import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";

import { companyService, expect, mailSettings, signedIn, termsService, test } from "#test/support";

const TERMS_EDITOR = "custom.TERMS_EDITOR";

/** Code's profiles plus a custom one holding only the terms operation. */
const DEFINITIONS: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  [TERMS_EDITOR]: { builtIn: false, grants: [], operations: ["employees.MANAGE_TERMS"] },
};

test("a holder of terms only creates terms", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", TERMS_EDITOR],
    definitions: DEFINITIONS,
  });

  const scotland = await termsService(orm, { today: "2026-11-09" }).createTerms(editor, {
    name: "Scotland",
    bankHolidayCalendar: "scotland",
  });

  expect(scotland).toMatchObject({ name: "Scotland" });
});

test("refuses a holder of terms only changing the company", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", TERMS_EDITOR],
    definitions: DEFINITIONS,
  });

  await expect(
    companyService(orm).update(editor, { name: "Changed company" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses a holder of terms only saving mail settings", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", TERMS_EDITOR],
    definitions: DEFINITIONS,
  });

  await expect(
    mailSettings(orm).save(editor, { source: "no_email" }, "https://saved.example.com"),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});
