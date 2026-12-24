import { useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { FilterBar, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";
import { type ReactNode, useState } from "react";

import { ExpenseLabelsDocument } from "../__generated__/graphql";
import { filterBarText } from "../filterBarText";
import { t } from "../i18n";
import type { ClaimFilterSearch, ManagementSearch } from "../managementSearch";

import { ClaimEmployeePicker } from "./ClaimEmployeePicker";
import { chipsOf, filterSearchOf, pendingChipsOf, type ClaimViewName } from "./claimFilters";
import { ClaimViews } from "./ClaimViews";
import { personName, usePayPeople } from "./payPeople";

const MAX_CHIPS = 6;

type Props = {
  search: ManagementSearch;
  view: ClaimViewName;
  toPayCount: string | undefined;
  onView: (view: ClaimViewName) => void;
  onSearch: (filters: ClaimFilterSearch) => void;
  actions: ReactNode;
};

/** To pay, All and Paid, plus the filters those claims keep. Actions sit with the chips. */
export function ClaimToolbar({ search, view, toPayCount, onView, onSearch, actions }: Props) {
  const viewer = useViewer();
  const viewerId = viewer.employee?.id ?? null;
  const labels = useQuery(ExpenseLabelsDocument);
  // The address holds the filters in its own order; the chips stay in the order they were added.
  const [order, setOrder] = useState<string[]>([]);
  const stored = chipsOf(search).toSorted(
    (one, other) => order.indexOf(one.field) - order.indexOf(other.field),
  );
  // A chip with no value yet is absent from the address. Hold the bar's chips until that settles.
  const [held, setHeld] = useState<FilterChip[] | null>(null);
  if (held && settled(held, stored, viewerId)) setHeld(null);
  const chips = held ?? stored;
  const { people } = usePayPeople(personIds(chips));
  return (
    <FilterBar
      fields={fields(labels.data?.labels ?? [])}
      chips={chips}
      maxChips={MAX_CHIPS}
      text={filterBarText()}
      onChange={(next) => {
        setHeld(next);
        setOrder(next.map(({ field }) => field));
        onSearch(filterSearchOf(next, viewerId));
      }}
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

/** The address has caught up and no chip is still waiting for a value. */
function settled(
  held: readonly FilterChip[],
  stored: readonly FilterChip[],
  viewerId: string | null,
): boolean {
  if (pendingChipsOf(held, viewerId).length > 0) return false;
  const address = (chips: readonly FilterChip[]) => JSON.stringify(filterSearchOf(chips, viewerId));
  return address(held) === address(stored);
}

function personIds(chips: ReturnType<typeof chipsOf>): string[] {
  return chips.flatMap((chip) => {
    if (chip.field !== "employee") return [];
    if (typeof chip.value === "string") return [chip.value];
    if (!Array.isArray(chip.value)) return [];
    return chip.value.filter((id): id is string => typeof id === "string");
  });
}
