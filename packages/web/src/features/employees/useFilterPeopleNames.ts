import { isAvailable, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";

import { useEmployeeNames } from "./useEmployeeNames";

/** Names the people a filter bar's person chips name, or undefined while a name is unknown. */
export function useFilterPeopleNames(
  fields: readonly FilterField[],
  chips: readonly FilterChip[],
): (id: string) => string | undefined {
  const personFields = new Set(
    fields.filter(({ kind }) => kind === "person").map(({ name }) => name),
  );
  const ids = [
    ...new Set(
      chips.flatMap((chip) =>
        (chip.operator === "isAnyOf" || chip.operator === "notAnyOf") &&
        personFields.has(chip.field) &&
        isAvailable(chip, fields)
          ? (chip.value as string[])
          : [],
      ),
    ),
  ];
  return useEmployeeNames(ids);
}
