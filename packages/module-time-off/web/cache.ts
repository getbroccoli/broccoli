import { type ApolloCache, evictRecord } from "@getbroccoli/web-sdk/data";
import { forgetHistory } from "@getbroccoli/web-sdk/people";

import { TimeOffSettingsDocument } from "./__generated__/graphql";

/**
 * Drops a person's cached time off: who's out for every range read, their figures and requests,
 * and whether the viewer may book for them, so whatever shows them reads them again. After a
 * change to their time off.
 */
export function forgetPersonTimeOff(cache: ApolloCache, employeeId: string): void {
  const id = cache.identify({ __typename: "Employee", id: employeeId });
  cache.evict({ id, fieldName: "whosOut" });
  cache.evict({ fieldName: "peopleOut" });
  forgetPersonTimeOffFigures(cache, employeeId);
}

/** Drops a person's figures and requests, so whatever shows them reads them again. */
function forgetPersonTimeOffFigures(cache: ApolloCache, employeeId: string): void {
  const id = cache.identify({ __typename: "Employee", id: employeeId });
  // No garbage collection: a bulk change calls this for each person moved.
  for (const fieldName of ["timeOffTypes", "timeOffRequests", "employmentTerms"]) {
    cache.evict({ id, fieldName });
  }
}

/**
 * After another feature changed a person's week, terms or profiles: their time off, and each type's
 * rules on their terms, which that change returned without.
 */
export function forgetEmployeeTimeOff(cache: ApolloCache, employeeId: string): void {
  forgetPersonTimeOff(cache, employeeId);
  // A week, terms or profile change can change what the viewer may book for them.
  cache.evict({
    id: cache.identify({ __typename: "Employee", id: employeeId }),
    fieldName: "canCreate",
  });
  // Only time off's rules leave their terms: the week and periods that change returned stay.
  cache.modify<{ employmentTerms: Record<string, unknown> | null }>({
    id: cache.identify({ __typename: "Employee", id: employeeId }),
    fields: {
      employmentTerms: (terms) => withoutTimeOff(terms),
    },
  });
}
/**
 * After an own rules change on the Employment terms tab, which returned the person's fresh rules:
 * the history that gained a line, and their figures, which follow the rules.
 */
export function forgetOwnRulesChange(cache: ApolloCache, employeeId: string): void {
  forgetHistory(cache);
  forgetPersonTimeOff(cache, employeeId);
}

/** After a cancellation: the person's time off, and the bookings only the calendar held, so a long-lived tab lets them go. */
export function forgetCancelledTimeOff(cache: ApolloCache, employeeId: string): void {
  forgetPersonTimeOff(cache, employeeId);
  cache.gc();
}

/** Removes a deleted time off type from every cached list, such as a person's balances. */
export function forgetTimeOffType(cache: ApolloCache, id: string): void {
  cache.batch({
    update(cache) {
      cache.updateQuery({ query: TimeOffSettingsDocument }, (data) =>
        data
          ? {
              ...data,
              timeOffSettings: {
                ...data.timeOffSettings,
                timeOffTypes: data.timeOffSettings.timeOffTypes.filter(
                  ({ timeOffType }) => timeOffType.id !== id,
                ),
              },
            }
          : data,
      );
      evictRecord(cache, "TimeOffType", id);
    },
  });
}

/** A person's cached terms, an embedded object, without time off's fields, `timeOff({...})` among them. */
function withoutTimeOff<Terms extends object | null>(terms: Terms): Terms {
  return (
    terms &&
    (Object.fromEntries(
      Object.entries(terms).filter(([field]) => !field.startsWith("timeOff")),
    ) as Terms)
  );
}
