import { useFragment } from "@apollo/client/react";

import { EmployeeNameFragmentDoc } from "@/__generated__/graphql";

import { useCustomFieldPeople } from "./useCustomFieldPeople";

/** Names employees by id, loading the ones not known yet; undefined while a name is unknown. */
export function useEmployeeNames(ids: readonly string[]): (id: string) => string | undefined {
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
