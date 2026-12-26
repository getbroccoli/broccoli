import { sql, type Orm } from "@getbroccoli/sdk/db";

import {
  calendarDate,
  seedOwnWeek,
  seedTermsWeek,
  seedWorkingPattern,
  workingPatternRepository,
  type TestSeed,
} from "@getbroccoli/api/testing";
import {
  seedTermsPolicy,
  seedTimeOff,
  seedTimeOffAssignment,
  timeOffPolicyRepository,
  timeOffService,
} from "@getbroccoli/module-time-off/testing";

import { ADMIN } from "./securityContexts";

/** A personal policy version under the same policy as the published terms rules. */
export async function seedLiveSettings(orm: Orm, seed: TestSeed) {
  const termsId = await seed.defaultTermsId();
  await orm.execute(sql`update terms set name='North Demo Terms' where id=${termsId}`);
  const unusedTerms = await seed.terms("Unused terms");
  const fileId = await seed.file({
    content: Buffer.from("source fixture"),
    mimeType: "text/plain",
  });
  const primary = await seed.employee({
    firstName: "Oliver",
    lastName: "Fixture",
    avatarFileId: fileId,
  });
  const other = await seed.employee({ firstName: "Robin", lastName: "Fixture" });
  await seed.manager(other.id, primary.id);

  const weeks = workingPatternRepository(orm);
  const [past] = await weeks.findAssignments({ termsIds: [termsId] });
  await weeks.endAssignment(past!.id, calendarDate("2025-12-31"));
  const current = await seedTermsWeek(orm, {
    termsId,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    minutes: [351, 372, 393, 414, 435, 56, 17],
    bankHolidayCalendar: "GB-SCT",
  });
  await seedTermsWeek(orm, {
    termsId,
    startDate: "2027-01-01",
    minutes: [120, 0, 240, 0, 300, 0, 0],
    bankHolidayCalendar: "GB-NIR",
  });
  const draft = await weeks.insertVersion(current.workingPatternId, {
    termsId,
    status: "draft",
    minutes: [1, 0, 0, 0, 0, 0, 0],
    bankHolidayCalendar: "GB-SCT",
  });
  const ownWeek = await seedWorkingPattern(orm, {
    name: "Fixture personal week",
    minutes: [45, 0, 0, 0, 0, 0, 0],
  });
  const ownWeekAssignment = await seedOwnWeek(orm, {
    employeeId: primary.id,
    versionId: ownWeek.versionId,
    startDate: "2025-01-01",
  });

  const type = await timeOffService(orm).createType(ADMIN, {
    name: "Study leave",
    private: true,
    approvalProcessKey: "owner_approval",
    icon: "book_open",
    colour: "purple",
    defaultRules: {
      balance: "balance_from_allowance",
      entitlementDays: 11.5,
      bankHolidays: "bank_holidays_on_top_of_allowance",
    },
  });
  await orm.execute(sql`update time_off_types set unit='hour' where id=${type.id}`);
  const policy = await seedTermsPolicy(orm, {
    termsId,
    timeOffTypeId: type.id,
    startDate: "2020-01-01",
    version: {
      balance: "balance_from_allowance",
      bankHolidays: "bank_holidays_on_top_of_allowance",
      leaveYear: { kind: "leave_year_from_fixed_date", month: 4, day: 6 },
      carryOver: { maxDays: 5, useBy: { month: 6, day: 30 } },
      rules: [
        {
          kind: "yearly_entitlement",
          entitlementDays: 24.5,
          entitlementDaysPerWeek: 5,
          maxDays: 29.5,
        },
        { kind: "service_extra", afterYears: 3, extraDays: 1.5 },
      ],
    },
  });
  const ownVersion = await timeOffPolicyRepository(orm).insertVersion(policy.id, {
    status: "published",
    balance: "balance_from_allowance",
    bankHolidays: "bank_holidays_on_top_of_allowance",
    leaveYear: { kind: "leave_year_from_employee_start_date" },
    carryOver: { maxDays: null, useBy: null },
    rules: [
      {
        kind: "yearly_entitlement",
        entitlementDays: 73.25,
        entitlementDaysPerWeek: 5,
        maxDays: null,
      },
    ],
  });
  const ownAssignment = await seedTimeOffAssignment(orm, {
    employeeId: primary.id,
    timeOffTypeId: type.id,
    timeOffPolicyId: policy.id,
    versionId: ownVersion,
  });
  const {
    rows: [ownRule],
  } = await orm.execute<{ id: string }>(sql`
    select id from time_off_allowance_rules where time_off_policy_version_id=${ownVersion} and entitlement_days=73.25`);
  if (!ownRule) throw new Error("Missing personal allowance rule");
  await seedTimeOff(orm, {
    employeeId: primary.id,
    timeOffTypeId: type.id,
    status: "approved",
    days: [{ date: "2026-05-04", dayPart: "full_day" }],
  });
  return {
    termsId,
    unusedTerms,
    primary,
    other,
    typeId: type.id,
    fileId,
    excluded: [
      draft,
      ownWeek.id,
      ownWeek.versionId,
      ownWeekAssignment,
      ownVersion,
      ownAssignment,
      ownRule.id,
    ],
  };
}
