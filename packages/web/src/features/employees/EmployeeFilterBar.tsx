import { FilterBar } from "@getbroccoli/web-sdk/ui";
import type { ComponentProps } from "react";

import { filterBarText } from "@/lib/filterBarText";

import { EmployeeFilterPeople } from "./EmployeeFilterPeople";
import { useFilterPeopleNames } from "./useFilterPeopleNames";

type Props = Omit<ComponentProps<typeof FilterBar>, "text" | "renderPersonPicker" | "personLabel">;

/** The app's filter bar, with its translations and employee picker. */
export function EmployeeFilterBar(props: Props) {
  const personLabel = useFilterPeopleNames(props.fields, props.chips);
  return (
    <FilterBar
      {...props}
      text={filterBarText()}
      renderPersonPicker={(picker) => <EmployeeFilterPeople {...picker} />}
      personLabel={personLabel}
    />
  );
}
