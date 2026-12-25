import { parseCalendarDate, type CalendarDate } from "@getbroccoli/sdk/dates";
import { z } from "zod";

import { timeOffAllowanceRules } from "./timeOffAllowanceRulesTable";
import { timeOffPolicyVersions } from "./timeOffPolicyVersionsTable";
import { timeOffTypes } from "./timeOffTypesTable";

const id = z.guid().toLowerCase();
const date = z.custom<CalendarDate>(
  (value) => typeof value === "string" && parseCalendarDate(value) !== undefined,
);
const decimal = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .nullable();
export const timeOffSeed = z.strictObject({
  timeOffTypes: z.array(
    z.strictObject({
      id,
      name: z.string(),
      typeKey: z.enum(timeOffTypes.typeKey.enumValues).nullable(),
      approvalProcessKey: z.enum(timeOffTypes.approvalProcessKey.enumValues).nullable(),
      private: z.boolean(),
      unit: z.enum(timeOffTypes.unit.enumValues),
      icon: z.enum(timeOffTypes.icon.enumValues).nullable(),
      colour: z.enum(timeOffTypes.colour.enumValues).nullable(),
      defaultBalance: z.enum(timeOffTypes.defaultBalance.enumValues),
      defaultEntitlementDays: decimal,
      defaultBankHolidays: z.enum(timeOffTypes.defaultBankHolidays.enumValues).nullable(),
    }),
  ),
  timeOffPolicies: z.array(z.strictObject({ id, timeOffTypeId: id, name: z.string().nullable() })),
  timeOffPolicyVersions: z.array(
    z.strictObject({
      id,
      timeOffPolicyId: id,
      status: z.literal("published"),
      revision: z.int(),
      balance: z.enum(timeOffPolicyVersions.balance.enumValues),
      bankHolidays: z.enum(timeOffPolicyVersions.bankHolidays.enumValues).nullable(),
      leaveYearStart: z.enum(timeOffPolicyVersions.leaveYearStart.enumValues).nullable(),
      leaveYearStartMonth: z.int().nullable(),
      leaveYearStartDay: z.int().nullable(),
      carryOverMaxDays: decimal,
      carryOverExpiryMonth: z.int().nullable(),
      carryOverExpiryDay: z.int().nullable(),
    }),
  ),
  timeOffPolicyAssignments: z.array(
    z.strictObject({
      id,
      termsId: id,
      timeOffTypeId: id,
      timeOffPolicyId: id,
      timeOffPolicyVersionId: id,
      startDate: date,
      endDate: date.nullable(),
    }),
  ),
  timeOffAllowanceRules: z.array(
    z.strictObject({
      id,
      timeOffPolicyVersionId: id,
      kind: z.enum(timeOffAllowanceRules.kind.enumValues),
      entitlementDays: decimal,
      entitlementDaysPerWeek: z.int().nullable(),
      maxDays: decimal,
      afterYears: z.int().nullable(),
      extraDays: decimal,
    }),
  ),
});
export type TimeOffSeed = z.infer<typeof timeOffSeed>;
