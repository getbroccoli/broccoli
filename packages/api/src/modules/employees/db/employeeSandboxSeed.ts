import { and, eq, inArray, isNotNull, isNull, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { parseCalendarDate, type CalendarDate } from "@getbroccoli/sdk/dates";
import { SETUP_START_DATE, STANDARD_WEEKS } from "@getbroccoli/sdk/employees";
import { ormOf, type OrmTransaction, type Tx } from "@getbroccoli/sdk/db";

import { employees } from "./employeesTable";
import { locations } from "./locationsTable";
import { terms } from "./termsTable";
import { workingPatternAssignments } from "./workingPatternAssignmentsTable";
import { workingPatterns } from "./workingPatternsTable";
import { workingPatternVersions } from "./workingPatternVersionsTable";

type ReadRows = <Row extends object>(query: {
  limit(size: number): PromiseLike<Row[]> & SQLWrapper;
}) => Promise<Row[]>;
type InsertRows = <Row>(
  rows: readonly Row[],
  insert: (batch: Row[]) => PromiseLike<unknown>,
) => Promise<void>;

const id = z.guid().toLowerCase();
const date = z.custom<CalendarDate>(
  (value) => typeof value === "string" && parseCalendarDate(value) !== undefined,
);
const minutes = z.int().min(0).max(1440);
const employeeSeed = z.strictObject({
  terms: z.array(
    z.strictObject({ id, name: z.string(), key: z.literal("default_terms").nullable() }),
  ),
  workingPatterns: z.array(z.strictObject({ id, name: z.string().nullable() })),
  workingPatternVersions: z.array(
    z.strictObject({
      id,
      workingPatternId: id,
      status: z.literal("published"),
      revision: z.int(),
      mondayMinutes: minutes,
      tuesdayMinutes: minutes,
      wednesdayMinutes: minutes,
      thursdayMinutes: minutes,
      fridayMinutes: minutes,
      saturdayMinutes: minutes,
      sundayMinutes: minutes,
      bankHolidayCalendar: z.enum(workingPatternVersions.bankHolidayCalendar.enumValues),
    }),
  ),
  workingPatternAssignments: z.array(
    z.strictObject({
      id,
      termsId: id,
      workingPatternVersionId: id,
      startDate: date,
      endDate: date.nullable(),
    }),
  ),
});
type EmployeeSeed = z.infer<typeof employeeSeed>;

/** Reads terms and their published working weeks. A shared pattern contributes only reached versions. */
export async function readEmployeeSandboxSeed(tx: OrmTransaction, read: ReadRows) {
  const assignments = await read(
    tx
      .select(assignmentColumns)
      .from(workingPatternAssignments)
      .where(
        and(
          isNotNull(workingPatternAssignments.termsId),
          isNull(workingPatternAssignments.employeeId),
        ),
      ),
  );
  const versionIds = [
    ...new Set(assignments.map(({ workingPatternVersionId }) => workingPatternVersionId)),
  ];
  const versions = await read(
    tx
      .select(versionColumns)
      .from(workingPatternVersions)
      .where(
        and(
          inArray(workingPatternVersions.id, versionIds),
          eq(workingPatternVersions.status, "published"),
        ),
      ),
  );
  const patternIds = [...new Set(versions.map(({ workingPatternId }) => workingPatternId))];
  return {
    terms: await read(tx.select(termsColumns).from(terms)),
    workingPatterns: await read(
      tx
        .select(patternColumns)
        .from(workingPatterns)
        .where(inArray(workingPatterns.id, patternIds)),
    ),
    workingPatternVersions: versions,
    workingPatternAssignments: assignments,
  };
}

export function prepareEmployeeSandboxImport(input: unknown) {
  const seed = employeeSeed.parse(input);
  const versions = new Set(
    seed.workingPatternAssignments.map((row) => row.workingPatternVersionId),
  );
  const patterns = new Set(seed.workingPatternVersions.map((row) => row.workingPatternId));
  const termsIds = new Set(seed.terms.map((row) => row.id));
  const assignmentIds = new Set(seed.workingPatternAssignments.map(({ id }) => id));
  if (
    seed.terms.filter(({ key }) => key === "default_terms").length !== 1 ||
    termsIds.size !== seed.terms.length ||
    assignmentIds.size !== seed.workingPatternAssignments.length ||
    seed.workingPatternAssignments.some(
      (row) => !termsIds.has(row.termsId) || (row.endDate !== null && row.endDate < row.startDate),
    ) ||
    !exactIds(versions, seed.workingPatternVersions) ||
    !exactIds(patterns, seed.workingPatterns)
  ) {
    throw new Error("INVALID_EMPLOYEE_SEED");
  }
  return {
    termsIds,
    apply: (tx: Tx, insertRows: InsertRows) => importEmployeeSandboxSeed(tx, seed, insertRows),
  };
}

/** Replaces only the fresh baseline; the source IDs are the new workspace's IDs. */
async function importEmployeeSandboxSeed(
  tx: Tx,
  seed: EmployeeSeed,
  insertRows: InsertRows,
): Promise<void> {
  const db = ormOf(tx);
  await removeBaseline(db);
  await insertRows(seed.terms, (rows) => db.insert(terms).values(rows));
  await insertRows(seed.workingPatterns, (rows) => db.insert(workingPatterns).values(rows));
  await insertRows(seed.workingPatternVersions, (rows) =>
    db.insert(workingPatternVersions).values(rows.map((row) => ({ ...row, termsId: null }))),
  );
  await insertRows(seed.workingPatternAssignments, (rows) =>
    db.insert(workingPatternAssignments).values(rows.map((row) => ({ ...row, employeeId: null }))),
  );
}

const termsColumns = { id: terms.id, name: terms.name, key: terms.key };
const patternColumns = { id: workingPatterns.id, name: workingPatterns.name };
const versionColumns = {
  id: workingPatternVersions.id,
  workingPatternId: workingPatternVersions.workingPatternId,
  status: workingPatternVersions.status,
  revision: workingPatternVersions.revision,
  mondayMinutes: workingPatternVersions.mondayMinutes,
  tuesdayMinutes: workingPatternVersions.tuesdayMinutes,
  wednesdayMinutes: workingPatternVersions.wednesdayMinutes,
  thursdayMinutes: workingPatternVersions.thursdayMinutes,
  fridayMinutes: workingPatternVersions.fridayMinutes,
  saturdayMinutes: workingPatternVersions.saturdayMinutes,
  sundayMinutes: workingPatternVersions.sundayMinutes,
  bankHolidayCalendar: workingPatternVersions.bankHolidayCalendar,
};
const assignmentColumns = {
  id: workingPatternAssignments.id,
  termsId: workingPatternAssignments.termsId,
  workingPatternVersionId: workingPatternAssignments.workingPatternVersionId,
  startDate: workingPatternAssignments.startDate,
  endDate: workingPatternAssignments.endDate,
};

function exactIds(ids: Set<string>, rows: readonly { id: string }[]): boolean {
  const selected = new Set(rows.map(({ id }) => id));
  return (
    selected.size === rows.length &&
    selected.size === ids.size &&
    rows.every(({ id }) => ids.has(id))
  );
}

async function removeBaseline(db: ReturnType<typeof ormOf>) {
  const [defaultTerms, ...otherTerms] = await db.select(termsColumns).from(terms).limit(2);
  const [pattern, ...otherPatterns] = await db
    .select(patternColumns)
    .from(workingPatterns)
    .limit(2);
  const [version, ...otherVersions] = await db
    .select({
      ...versionColumns,
      termsId: workingPatternVersions.termsId,
    })
    .from(workingPatternVersions)
    .limit(2);
  const [assignment, ...otherAssignments] = await db
    .select({
      ...assignmentColumns,
      employeeId: workingPatternAssignments.employeeId,
    })
    .from(workingPatternAssignments)
    .limit(2);
  if (
    !defaultTerms ||
    defaultTerms.key !== "default_terms" ||
    defaultTerms.name !== "England and Wales" ||
    !pattern ||
    pattern.name !== null ||
    !version ||
    !isBaselineVersion(version, pattern.id) ||
    !assignment ||
    assignment.termsId !== defaultTerms.id ||
    assignment.workingPatternVersionId !== version.id ||
    assignment.employeeId !== null ||
    assignment.startDate !== SETUP_START_DATE ||
    assignment.endDate !== null ||
    otherTerms.length ||
    otherPatterns.length ||
    otherVersions.length ||
    otherAssignments.length ||
    (await db.select({ id: employees.id }).from(employees).limit(1)).length ||
    (await db.select({ id: locations.id }).from(locations).limit(1)).length
  ) {
    throw new Error("UNEXPECTED_EMPLOYEE_BASELINE");
  }
  await db.delete(workingPatternAssignments).where(eq(workingPatternAssignments.id, assignment.id));
  await db.delete(workingPatternVersions).where(eq(workingPatternVersions.id, version.id));
  await db.delete(workingPatterns).where(eq(workingPatterns.id, pattern.id));
  await db.delete(terms).where(eq(terms.id, defaultTerms.id));
}

function isBaselineVersion(
  version: typeof workingPatternVersions.$inferSelect,
  patternId: string,
): boolean {
  const { minutes } = STANDARD_WEEKS.monday_to_friday_7_5_hours;
  return (
    version.workingPatternId === patternId &&
    version.status === "published" &&
    version.termsId === null &&
    version.revision === 1 &&
    version.bankHolidayCalendar === "england_and_wales" &&
    version.mondayMinutes === minutes[0] &&
    version.tuesdayMinutes === minutes[1] &&
    version.wednesdayMinutes === minutes[2] &&
    version.thursdayMinutes === minutes[3] &&
    version.fridayMinutes === minutes[4] &&
    version.saturdayMinutes === minutes[5] &&
    version.sundayMinutes === minutes[6]
  );
}
