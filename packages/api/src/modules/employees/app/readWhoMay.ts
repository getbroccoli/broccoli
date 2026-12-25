import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employee, TrustedEmployees } from "@getbroccoli/sdk/employees";
import {
  isInRecordScope,
  PrincipalSecurityContext,
  type ProfileDefinitions,
  profilesOf,
  type RecordScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { createOwnerService } from "../../../core/instance";
import { permissionProfileRepository, readProfileDefinitions } from "../../../core/security";
import { employmentRepository, findEmployeesWithUsers } from "../db";
import { employeeDirectory } from "./employeeDirectory";

const owners = createOwnerService();

/** Who may act on each employee's records, asked of the same security context their requests get. */
export async function readWhoMay(
  tx: Tx,
  profiles: ProfileDefinitions,
  { object, action, employeeIds }: Parameters<TrustedEmployees["readWhoMay"]>[0],
): Promise<Map<string, Employee[]>> {
  const holders = (await readSignedInPeople(tx, profiles)).filter(({ ctx }) =>
    ctx.hasGrant(object, action),
  );
  const present = await withoutLeavers(tx, holders);
  // The transaction has one connection, so the scopes are read one after another.
  const scopes: { employee: Employee; scope: RecordScope }[] = [];
  for (const { employee, ctx } of present) {
    scopes.push({ employee, scope: await ctx.recordScope(object, action) });
  }
  return new Map(
    employeeIds.map((id) => [
      id,
      scopes.filter(({ scope }) => isInRecordScope(scope, id)).map(({ employee }) => employee),
    ]),
  );
}

/** One person who can sign in, with the security context a request of theirs would get. */
interface SignedInPerson {
  employee: Employee;
  ctx: SecurityContext;
}

async function readSignedInPeople(tx: Tx, profiles: ProfileDefinitions): Promise<SignedInPerson[]> {
  const employees = await findEmployeesWithUsers(tx);
  const definitions = await readProfileDefinitions(tx, profiles);
  const owner = await owners.readOwner(tx);
  const stored = await permissionProfileRepository(tx).findProfiles(
    employees.map(({ userId }) => userId),
  );
  const directory = employeeDirectory(tx);
  return employees.sort(byName).map((employee) => {
    const { userId } = employee;
    const isOwner = userId === owner?.userId;
    const user = {
      userId,
      email: employee.email,
      isOwner,
      permissionProfiles: profilesOf(stored.get(userId) ?? [], isOwner, definitions),
      employeeId: employee.id,
    };
    return {
      employee,
      ctx: PrincipalSecurityContext.user(user, directory, { profiles: definitions }),
    };
  });
}

async function withoutLeavers(
  tx: Tx,
  people: readonly SignedInPerson[],
): Promise<SignedInPerson[]> {
  const periods = await employmentRepository(tx).findPeriods(
    people.map(({ employee }) => employee.id),
  );
  const today = todayInUtc();
  return people.filter(({ employee }) => {
    const lastDay = periods.get(employee.id)?.at(-1)?.endDate;
    return !lastDay || lastDay >= today;
  });
}

function byName(one: Employee, other: Employee): number {
  return one.firstName.localeCompare(other.firstName) || one.lastName.localeCompare(other.lastName);
}
