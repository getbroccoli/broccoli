import { useFragment } from "@apollo/client/react";
import { isAvailable, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";

import { EmployeeNameFragmentDoc } from "@/__generated__/graphql";

import { useCustomFieldPeople } from "./useCustomFieldPeople";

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
  const { data } = useFragment({
    fragment: EmployeeNameFragmentDoc,
    from: ids.map((id) => ({ __typename: "Employee" as const, id })),
  });
  const names = new Map(
    data.flatMap((employee) =>
      employee?.id &&
      typeof employee.firstName === "string" &&
      typeof employee.lastName === "string"
        ? [[employee.id, `${employee.firstName} ${employee.lastName}`] as const]
        : [],
    ),
  );
  useCustomFieldPeople(ids.filter((id) => !names.has(id)));
  return (id) => names.get(id);
}
