import { useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { FilterBar, type FilterField } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { ExpenseLabelsDocument } from "../__generated__/graphql";
import { filterBarText } from "../filterBarText";
import { t } from "../i18n";
import type { ManagementSearch } from "../managementSearch";

import { ClaimEmployeePicker } from "./ClaimEmployeePicker";
import { chipsOf, filterSearchOf, type ClaimViewName } from "./claimFilters";
import { ClaimViews } from "./ClaimViews";
import { personName, usePayPeople } from "./payPeople";

const MAX_CHIPS = 6;

/** To pay, All and Paid, plus the filters those claims keep. Actions sit with the chips. */
export function ClaimToolbar({
  search,
  view,
  toPayCount,
  onView,
  onSearch,
  actions,
}: {
  search: ManagementSearch;
  view: ClaimViewName;
  toPayCount: number | undefined;
  onView: (view: ClaimViewName) => void;
  onSearch: (filters: Omit<ManagementSearch, "tab" | "view">) => void;
  actions: ReactNode;
}) {
  const viewer = useViewer();
  const labels = useQuery(ExpenseLabelsDocument);
  const chips = chipsOf(search);
  const { people } = usePayPeople(personIds(chips));
  return (
    <FilterBar
      fields={fields(labels.data?.labels ?? [])}
      chips={chips}
      maxChips={MAX_CHIPS}
      text={filterBarText()}
      onChange={(next) => onSearch(filterSearchOf(next, viewer.employee?.id ?? null))}
      renderPersonPicker={(picker) => <ClaimEmployeePicker {...picker} />}
      personLabel={(id) => personName(people.get(id)) || undefined}
      trailing={actions}
    >
      <ClaimViews active={view} toPayCount={toPayCount} onChange={onView} />
    </FilterBar>
  );
}

function fields(labels: readonly { id: string; name: string }[]): FilterField[] {
  return [
    { name: "employee", label: t("management.column.employee"), kind: "person" },
    { name: "submitted", label: t("expenses.column.submitted"), kind: "date" },
    {
      name: "labels",
      label: t("management.filter.labels"),
      // `choice` offers empty and not-empty. Kind `labels` only offers any-of.
      kind: "choice",
      options: labels.map((label) => ({ id: label.id, label: label.name })),
    },
  ];
}

function personIds(chips: ReturnType<typeof chipsOf>): string[] {
  return chips.flatMap((chip) => {
    if (chip.field !== "employee") return [];
    if (typeof chip.value === "string") return [chip.value];
    if (!Array.isArray(chip.value)) return [];
    return chip.value.filter((id): id is string => typeof id === "string");
  });
}
