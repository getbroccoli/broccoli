import { useQuery } from "@getbroccoli/web-sdk/data";

import {
  type BankHolidayCalendar,
  LocationCalendarSuggestionsDocument,
} from "../__generated__/graphql";
import type { TimeOffSetupState } from "./timeOffChoice";

/** Each location's nation: the owner's pick, else what Broccoli's AI is sure of from the name. */
export function useLocationNations(
  locations: readonly { name: string }[],
  picked: TimeOffSetupState["picked"],
) {
  const { data, loading } = useQuery(LocationCalendarSuggestionsDocument, {
    variables: { locationNames: locations.map(({ name }) => name) },
    skip: locations.length === 0,
  });
  const suggestions = data?.locationCalendarSuggestions ?? [];
  /** Null where the AI couldn't tell: only the owner knows, so they choose. */
  const nationOf = (name: string): BankHolidayCalendar | null => {
    // Own keys only: a location may be named like an object's built-in property, such as "constructor".
    if (Object.hasOwn(picked, name)) return picked[name]!;
    const suggestion = suggestions.find((s) => s.locationName === name);
    return suggestion && !suggestion.unsure ? suggestion.bankHolidayCalendar : null;
  };
  return {
    nationOf,
    checking: loading,
    /** Whether the AI filled in any nation from the names. */
    suggested: suggestions.some(({ unsure }) => !unsure),
  };
}
