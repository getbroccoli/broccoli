import { type ApolloCache, makeVar } from "@apollo/client";

import {
  DepartmentNameFragmentDoc,
  EmployeeNameFragmentDoc,
  EmployeePanelDocument,
  LocationNameFragmentDoc,
} from "@/__generated__/graphql";
import { evictRecord } from "@getbroccoli/web-sdk/data";
import { forgetHistory } from "@getbroccoli/web-sdk/people";
import { forgetSession } from "@/apollo";
import { addHistoryLine } from "@/features/records";

import { personCacheParts } from "./EmployeePanel/moduleParts";

/** A history line a change returned, with the employee it is about. */
type EmployeeHistoryLine = Parameters<typeof addHistoryLine>[1]["line"] & {
  record?: { id: string } | null;
};

/**
 * Records the employee as absent before eviction, so an active panel query stays complete
 * without refetching. Every cached list loses their row and reopening them finds nobody.
 */
export function forgetEmployee(cache: ApolloCache, id: string): void {
  cache.batch({
    update(cache) {
      cache.writeQuery({
        query: EmployeePanelDocument,
        variables: { id },
        data: { employee: null },
      });
      evictRecord(cache, "Employee", id);
    },
  });
}

/** Adds lines a change just wrote, such as "manager removed", to each employee's cached history. */
export function addEmployeeHistoryLines(
  cache: ApolloCache,
  lines: readonly EmployeeHistoryLine[],
): void {
  for (const line of lines) {
    if (line.record) {
      addHistoryLine(cache, { recordType: "EMPLOYEE", recordId: line.record.id, line });
    }
  }
}

/** Shows an uploaded photo wherever the employee is cached, and reads their history again. */
export function rememberAvatar(
  cache: ApolloCache,
  employeeId: string,
  avatarUrl: string | null,
): void {
  cache.modify({
    id: cache.identify({ __typename: "Employee", id: employeeId }),
    fields: { avatarUrl: () => avatarUrl },
  });
  forgetHistory(cache);
}

/** The name of an employee the cache holds, such as a manager the panel or the picker loaded. */
export function cachedEmployeeName(cache: ApolloCache, id: string): string | null {
  const employee = cache.readFragment({
    id: cache.identify({ __typename: "Employee", id }),
    fragment: EmployeeNameFragmentDoc,
  });
  return employee && `${employee.firstName} ${employee.lastName}`;
}

/** The name of a location the cache holds, such as one the panel or the picker loaded. */
export function cachedLocationName(cache: ApolloCache, id: string): string | null {
  return (
    cache.readFragment({
      id: cache.identify({ __typename: "Location", id }),
      fragment: LocationNameFragmentDoc,
    })?.name ?? null
  );
}

/** The name of a department the cache holds, such as one the panel or the picker loaded. */
export function cachedDepartmentName(cache: ApolloCache, id: string): string | null {
  return (
    cache.readFragment({
      id: cache.identify({ __typename: "Department", id }),
      fragment: DepartmentNameFragmentDoc,
    })?.name ?? null
  );
}

/**
 * Drops what a change to an employee's week or terms leaves stale: history, and what modules
 * cached about them.
 */
export function forgetTermsChange(cache: ApolloCache, employeeId: string): void {
  forgetHistory(cache);
  forgetModuleParts(cache, employeeId);
}

/** Lets every module drop what it cached about a person, after a change to them. */
export function forgetModuleParts(cache: ApolloCache, employeeId: string): void {
  for (const forget of personCacheParts.allParts()) forget(cache, employeeId);
}

/** Drops every cached list of employees, so a change that moves someone in a sorted list, such as People by Territory, reads them again. */
export function forgetEmployeeLists(cache: ApolloCache): void {
  employeeListsRevision(employeeListsRevision() + 1);
  cache.evict({ id: "ROOT_QUERY", fieldName: "employees" });
}

/** A new revision means a selected employee may have left the current filter. */
export const employeeListsRevision = makeVar(0);

/**
 * Drops cached people lists and holder counts after profiles are given or removed, and the
 * session, as the caller may be among the people.
 */
export function forgetProfileAssignments(cache: ApolloCache, profileKeys: readonly string[]): void {
  forgetEmployeeLists(cache);
  forgetSession();
  for (const key of profileKeys) {
    const id = cache.identify({ __typename: "PermissionProfile", id: key });
    if (id) cache.evict({ id, fieldName: "peopleCount" });
  }
}
