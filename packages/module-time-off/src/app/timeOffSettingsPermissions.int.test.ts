import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";

import {
  expect,
  mailSettings,
  OWNER,
  seedTimeOffType,
  signedIn,
  termsPublishService,
  termsService,
  test,
  timeOffPolicyService,
  timeOffService,
} from "#test/support";
import { timeOffPolicyRepository } from "../db";

const COORDINATOR = "custom.TIME_OFF_COORDINATOR";
const TERMS_EDITOR = "custom.TERMS_EDITOR";

/** Code's profiles plus two custom ones, each holding a single operation. */
const DEFINITIONS: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  [COORDINATOR]: { builtIn: false, grants: [], operations: ["timeOff.MANAGE_SETTINGS"] },
  [TERMS_EDITOR]: { builtIn: false, grants: [], operations: ["employees.MANAGE_TERMS"] },
};

test("a holder of time off settings only adds a time off type", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", COORDINATOR],
    definitions: DEFINITIONS,
  });

  const created = await timeOffService(orm).createType(coordinator, studyLeave);

  expect(created).toMatchObject({ name: "Study leave" });
});

test("a holder of time off settings only saves time off rules for terms", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", COORDINATOR],
    definitions: DEFINITIONS,
  });
  const termsId = await seed.defaultTermsId();
  const type = await seedTimeOffType(orm, "Study leave");

  const draft = await timeOffPolicyService(orm).saveTimeOffPolicy(coordinator, {
    termsId,
    timeOffTypeId: type.id,
    rules: { balance: "unlimited_balance" },
  });

  expect(draft).toMatchObject({ termsId, status: "draft" });
});

test("refuses a holder of time off settings only creating terms", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", COORDINATOR],
    definitions: DEFINITIONS,
  });

  await expect(
    termsService(orm).createTerms(coordinator, {
      name: "Scotland",
      bankHolidayCalendar: "scotland",
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses a holder of time off settings only saving mail settings", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", COORDINATOR],
    definitions: DEFINITIONS,
  });

  await expect(
    mailSettings(orm).save(coordinator, { source: "no_email" }, "https://saved.example.com"),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("a holder of terms only publishes terms with time off rules drafts", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", TERMS_EDITOR],
    definitions: DEFINITIONS,
  });
  const termsId = await seed.defaultTermsId();
  const type = await seedTimeOffType(orm, "Study leave");
  const draft = await timeOffPolicyService(orm).saveTimeOffPolicy(OWNER, {
    termsId,
    timeOffTypeId: type.id,
    rules: { balance: "unlimited_balance" },
  });

  await termsPublishService(orm).publishTerms(editor, {
    termsId,
    versions: [draft],
    startDate: "2026-01-01",
    owners: [{ termsId }],
  });

  expect(await timeOffPolicyRepository(orm).findAssignments({ termsIds: [termsId] })).toMatchObject(
    [{ versionId: draft.id, owner: { termsId }, startDate: "2026-01-01" }],
  );
});

test("a holder of terms only reads the terms' time off rules drafts", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", TERMS_EDITOR],
    definitions: DEFINITIONS,
  });
  const termsId = await seed.defaultTermsId();
  const type = await seedTimeOffType(orm, "Study leave");
  const draft = await timeOffPolicyService(orm).saveTimeOffPolicy(OWNER, {
    termsId,
    timeOffTypeId: type.id,
    rules: { balance: "unlimited_balance" },
  });

  const result = await timeOffService(orm).readTermsTimeOff(editor, [termsId]);

  expect(result.get(termsId)!.find(({ timeOffType }) => timeOffType.id === type.id)).toMatchObject({
    unpublished: { id: draft.id },
  });
});

test("refuses a holder of terms only adding a time off type", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const editor = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", TERMS_EDITOR],
    definitions: DEFINITIONS,
  });

  await expect(timeOffService(orm).createType(editor, studyLeave)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

const studyLeave = {
  name: "Study leave",
  approvalProcessKey: "manager_approval",
  icon: "graduation_cap",
  colour: "blue",
  private: false,
  defaultRules: {
    balance: "balance_from_allowance",
    entitlementDays: 12.5,
    bankHolidays: "bank_holidays_on_top_of_allowance",
  },
} as const;
