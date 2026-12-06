import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  ormOf,
  sql,
  type OrmTransaction,
  type Tx,
} from "@broccoli/sdk/db";
import { parseCalendarDate, type CalendarDate } from "@broccoli/sdk/dates";
import { z } from "zod";

import { STANDARD_TIME_OFF_TYPES } from "../domain";

import { timeOffAllowanceRules } from "./timeOffAllowanceRulesTable";
import { timeOffPolicies } from "./timeOffPoliciesTable";
import { timeOffPolicyAssignments } from "./timeOffPolicyAssignmentsTable";
import { timeOffPolicyVersions } from "./timeOffPolicyVersionsTable";
import { timeOffTypeColumns } from "./timeOffTypeColumns";
import { timeOffTypes } from "./timeOffTypesTable";

type ReadRows = <Row extends object>(query: {
  limit(size: number): PromiseLike<Row[]> & { getSQL(): ReturnType<typeof sql> };
}) => Promise<Row[]>;

const id = z.guid();
const date = z.custom<CalendarDate>(
  (value) => typeof value === "string" && parseCalendarDate(value) !== undefined,
);
const decimal = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .nullable();
const timeOffSeed = z.strictObject({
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
type TimeOffSeed = z.infer<typeof timeOffSeed>;
type InsertRows = <Row>(
  rows: readonly Row[],
  insert: (batch: Row[]) => PromiseLike<unknown>,
) => Promise<void>;

/** The built-in release's private seed contribution; it is not registered by module packages. */
export const timeOffSandboxSeed = {
  read: readTimeOffSettings,
  prepareImport(input: unknown, termsIds: ReadonlySet<string>) {
    const seed = timeOffSeed.parse(input);
    requirePolicyClosure(seed, termsIds);
    requireAllowanceRules(seed);
    return (tx: Tx, insertRows: InsertRows) => importTimeOffSettings(tx, seed, insertRows);
  },
};

async function readTimeOffSettings(tx: OrmTransaction, read: ReadRows) {
  const assignments = await read(
    tx
      .select(assignmentColumns)
      .from(timeOffPolicyAssignments)
      .where(
        and(
          isNotNull(timeOffPolicyAssignments.termsId),
          isNull(timeOffPolicyAssignments.employeeId),
        ),
      ),
  );
  const versionIds = [...new Set(assignments.flatMap((row) => row.timeOffPolicyVersionId ?? []))];
  const versions = await read(
    tx
      .select(versionColumns)
      .from(timeOffPolicyVersions)
      .where(
        and(
          inArray(timeOffPolicyVersions.id, versionIds),
          eq(timeOffPolicyVersions.status, "published"),
        ),
      ),
  );
  const policyIds = [...new Set(versions.map(({ timeOffPolicyId }) => timeOffPolicyId))];
  const publishedIds = versions.map(({ id }) => id);
  return {
    timeOffTypes: await read(tx.select(typeColumns).from(timeOffTypes)),
    timeOffPolicies: await read(
      tx.select(policyColumns).from(timeOffPolicies).where(inArray(timeOffPolicies.id, policyIds)),
    ),
    timeOffPolicyVersions: versions,
    timeOffPolicyAssignments: assignments,
    timeOffAllowanceRules: await read(
      tx
        .select(ruleColumns)
        .from(timeOffAllowanceRules)
        .where(inArray(timeOffAllowanceRules.timeOffPolicyVersionId, publishedIds)),
    ),
  };
}

function requirePolicyClosure(seed: TimeOffSeed, termsIds: ReadonlySet<string>): void {
  const types = new Set(seed.timeOffTypes.map(({ id }) => id));
  const policies = new Map(
    seed.timeOffPolicies.map(({ id, timeOffTypeId }) => [id, timeOffTypeId]),
  );
  const versions = new Map(
    seed.timeOffPolicyVersions.map(({ id, timeOffPolicyId }) => [id, timeOffPolicyId]),
  );
  const reachedVersions = new Set(
    seed.timeOffPolicyAssignments.map(({ timeOffPolicyVersionId }) => timeOffPolicyVersionId),
  );
  const assignmentIds = new Set(seed.timeOffPolicyAssignments.map(({ id }) => id));
  if (
    versions.size !== seed.timeOffPolicyVersions.length ||
    versions.size !== reachedVersions.size ||
    policies.size !== seed.timeOffPolicies.length ||
    policies.size !== new Set(versions.values()).size ||
    types.size !== seed.timeOffTypes.length ||
    assignmentIds.size !== seed.timeOffPolicyAssignments.length ||
    seed.timeOffPolicyAssignments.some(
      (row) =>
        !termsIds.has(row.termsId) ||
        !types.has(row.timeOffTypeId) ||
        versions.get(row.timeOffPolicyVersionId) !== row.timeOffPolicyId ||
        policies.get(row.timeOffPolicyId) !== row.timeOffTypeId,
    ) ||
    seed.timeOffAllowanceRules.some((row) => !versions.has(row.timeOffPolicyVersionId))
  ) {
    throw new Error("INVALID_TIME_OFF_SEED");
  }
}

function requireAllowanceRules(seed: TimeOffSeed): void {
  const ruleIds = new Set(seed.timeOffAllowanceRules.map(({ id }) => id));
  const yearly = seed.timeOffAllowanceRules.filter(({ kind }) => kind === "yearly_entitlement");
  const yearlyVersions = new Set(
    yearly.map(({ timeOffPolicyVersionId }) => timeOffPolicyVersionId),
  );
  if (
    ruleIds.size !== seed.timeOffAllowanceRules.length ||
    yearlyVersions.size !== yearly.length ||
    seed.timeOffPolicyVersions.some(
      ({ id, balance }) => (balance === "balance_from_allowance") !== yearlyVersions.has(id),
    )
  ) {
    throw new Error("INVALID_TIME_OFF_SEED");
  }
}

async function importTimeOffSettings(
  tx: Tx,
  seed: TimeOffSeed,
  insertRows: InsertRows,
): Promise<void> {
  const db = ormOf(tx);
  await removeBaseline(db);
  await insertRows(seed.timeOffTypes, (rows) => db.insert(timeOffTypes).values(rows));
  await insertRows(seed.timeOffPolicies, (rows) => db.insert(timeOffPolicies).values(rows));
  await insertRows(seed.timeOffPolicyVersions, (rows) =>
    db
      .insert(timeOffPolicyVersions)
      .values(rows.map((row) => ({ ...row, termsId: null, stops: false }))),
  );
  await insertRows(seed.timeOffPolicyAssignments, (rows) =>
    db.insert(timeOffPolicyAssignments).values(rows.map((row) => ({ ...row, employeeId: null }))),
  );
  await insertRows(seed.timeOffAllowanceRules, (rows) =>
    db.insert(timeOffAllowanceRules).values(rows),
  );
}

const typeColumns = {
  id: timeOffTypes.id,
  name: timeOffTypes.name,
  typeKey: timeOffTypes.typeKey,
  approvalProcessKey: timeOffTypes.approvalProcessKey,
  private: timeOffTypes.private,
  unit: timeOffTypes.unit,
  icon: timeOffTypes.icon,
  colour: timeOffTypes.colour,
  defaultBalance: timeOffTypes.defaultBalance,
  defaultEntitlementDays: timeOffTypes.defaultEntitlementDays,
  defaultBankHolidays: timeOffTypes.defaultBankHolidays,
};
const policyColumns = {
  id: timeOffPolicies.id,
  timeOffTypeId: timeOffPolicies.timeOffTypeId,
  name: timeOffPolicies.name,
};
const versionColumns = {
  id: timeOffPolicyVersions.id,
  timeOffPolicyId: timeOffPolicyVersions.timeOffPolicyId,
  status: timeOffPolicyVersions.status,
  revision: timeOffPolicyVersions.revision,
  balance: timeOffPolicyVersions.balance,
  bankHolidays: timeOffPolicyVersions.bankHolidays,
  leaveYearStart: timeOffPolicyVersions.leaveYearStart,
  leaveYearStartMonth: timeOffPolicyVersions.leaveYearStartMonth,
  leaveYearStartDay: timeOffPolicyVersions.leaveYearStartDay,
};
const assignmentColumns = {
  id: timeOffPolicyAssignments.id,
  termsId: timeOffPolicyAssignments.termsId,
  timeOffTypeId: timeOffPolicyAssignments.timeOffTypeId,
  timeOffPolicyId: timeOffPolicyAssignments.timeOffPolicyId,
  timeOffPolicyVersionId: timeOffPolicyAssignments.timeOffPolicyVersionId,
  startDate: timeOffPolicyAssignments.startDate,
  endDate: timeOffPolicyAssignments.endDate,
};
const ruleColumns = {
  id: timeOffAllowanceRules.id,
  timeOffPolicyVersionId: timeOffAllowanceRules.timeOffPolicyVersionId,
  kind: timeOffAllowanceRules.kind,
  entitlementDays: timeOffAllowanceRules.entitlementDays,
  entitlementDaysPerWeek: timeOffAllowanceRules.entitlementDaysPerWeek,
  maxDays: timeOffAllowanceRules.maxDays,
  afterYears: timeOffAllowanceRules.afterYears,
  extraDays: timeOffAllowanceRules.extraDays,
};

async function removeBaseline(db: ReturnType<typeof ormOf>) {
  const rows = await db.select(typeColumns).from(timeOffTypes).limit(5);
  if (
    rows.length !== Object.keys(STANDARD_TIME_OFF_TYPES).length ||
    rows.some((row) => !isBaselineType(row)) ||
    (await db.select({ id: timeOffPolicies.id }).from(timeOffPolicies).limit(1)).length ||
    (await db.select({ id: timeOffPolicyVersions.id }).from(timeOffPolicyVersions).limit(1))
      .length ||
    (await db.select({ id: timeOffPolicyAssignments.id }).from(timeOffPolicyAssignments).limit(1))
      .length ||
    (await db.select({ id: timeOffAllowanceRules.id }).from(timeOffAllowanceRules).limit(1)).length
  ) {
    throw new Error("UNEXPECTED_TIME_OFF_BASELINE");
  }
  await db.delete(timeOffTypes).where(
    inArray(
      timeOffTypes.id,
      rows.map(({ id }) => id),
    ),
  );
}

function isBaselineType(row: typeof timeOffTypes.$inferSelect): boolean {
  const standard = row.typeKey && STANDARD_TIME_OFF_TYPES[row.typeKey];
  if (!standard) return false;
  const baseline = timeOffTypeColumns(standard);
  return (
    row.name === baseline.name &&
    row.approvalProcessKey === baseline.approvalProcessKey &&
    row.private === baseline.private &&
    row.icon === baseline.icon &&
    row.colour === baseline.colour &&
    row.unit === "day" &&
    row.defaultBalance === baseline.defaultBalance &&
    row.defaultEntitlementDays === baseline.defaultEntitlementDays &&
    row.defaultBankHolidays === baseline.defaultBankHolidays
  );
}
