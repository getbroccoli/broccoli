import { useFragment } from "@apollo/client/react";
import { FilterBar, isAvailable } from "@getbroccoli/web-sdk/ui";
import type { ComponentProps } from "react";

import { EmployeeNameFragmentDoc } from "@/__generated__/graphql";

import { EmployeeFilterPeople } from "./EmployeeFilterPeople";
import { filterBarText } from "./filterBarText";
import { useCustomFieldPeople } from "./useCustomFieldPeople";

type Props = Omit<ComponentProps<typeof FilterBar>, "text" | "renderPersonPicker" | "personLabel">;

/** The app's filter bar, with its translations and employee picker. */
export function EmployeeFilterBar(props: Props) {
  const personFields = new Set(
    props.fields.filter(({ kind }) => kind === "person").map(({ name }) => name),
  );
  const ids = [
    ...new Set(
      props.chips.flatMap((chip) =>
        (chip.operator === "isAnyOf" || chip.operator === "notAnyOf") &&
        personFields.has(chip.field) &&
        isAvailable(chip, props.fields)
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
  return (
    <FilterBar
      {...props}
      text={filterBarText()}
      renderPersonPicker={(picker) => <EmployeeFilterPeople {...picker} />}
      personLabel={(id) => names.get(id)}
    />
  );
}
