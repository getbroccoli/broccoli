import type { ApolloCache } from "@apollo/client";

import { TimeOffSettingsDocument } from "@/__generated__/graphql";
import { evictRecord } from "@/apollo";
import { forgetWhosOut } from "@/features/employees";

/**
 * Drops a person's cached who's out, for every month read, and their figures, after their time
 * off changes, so a month or the type menu read later asks the API again.
 */
export function evictWhosOut(cache: ApolloCache, employeeId: string): void {
  cache.evict({
    id: cache.identify({ __typename: "Employee", id: employeeId }),
    fieldName: "timeOffTypes",
  });
  forgetWhosOut(cache, employeeId);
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
