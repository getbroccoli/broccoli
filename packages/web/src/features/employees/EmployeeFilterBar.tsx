import { useCache } from "@getbroccoli/web-sdk/data";
import { FilterBar } from "@getbroccoli/web-sdk/ui";
import type { ComponentProps } from "react";

import { cachedEmployeeName } from "./cache";
import { EmployeeFilterPeople } from "./EmployeeFilterPeople";
import { filterBarText } from "./filterBarText";

type Props = Omit<ComponentProps<typeof FilterBar>, "text" | "renderPersonPicker" | "personLabel">;

/** The app's filter bar, with its translations and employee picker. */
export function EmployeeFilterBar(props: Props) {
  const cache = useCache();
  return (
    <FilterBar
      {...props}
      text={filterBarText()}
      renderPersonPicker={(picker) => <EmployeeFilterPeople {...picker} />}
      personLabel={(id) => cachedEmployeeName(cache, id) ?? undefined}
    />
  );
}
