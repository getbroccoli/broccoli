import { useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { FilterBar, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";
import { type ReactNode, useState } from "react";

import { ExpenseLabelsDocument } from "../__generated__/graphql";
import { filterBarText } from "../filterBarText";
import { t } from "../i18n";
import { claimFiltersOf, type ClaimFilterSearch, type ManagementSearch } from "../managementSearch";

import { ClaimEmployeePicker } from "./ClaimEmployeePicker";
import { chipsOf, filterSearchOf, type ClaimViewName } from "./claimFilters";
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
  const { chips, holdChips } = useHeldChips(search, viewerId);
  const { people } = usePayPeople(personIds(chips));
  return (
    <FilterBar
      fields={fields(labels.data?.labels ?? [])}
      chips={chips}
      maxChips={MAX_CHIPS}
      text={filterBarText()}
      onChange={(next) => {
        holdChips(next);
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

/**
 * The address keeps neither the chips' order nor one without all its values, so the bar shows the
 * chips as they were changed until the address changes some other way, such as going back.
 */
function useHeldChips(search: ManagementSearch, viewerId: string | null) {
  const address = addressOf(search);
  const [held, setHeld] = useState<{ chips: FilterChip[]; before: string | null } | null>(null);
  if (held && address === addressOf(filterSearchOf(held.chips, viewerId))) {
    if (held.before !== null) setHeld({ ...held, before: null });
  } else if (held && address !== held.before) {
    setHeld(null);
  }
  return {
    chips: held?.chips ?? chipsOf(search),
    holdChips: (chips: FilterChip[]) => setHeld({ chips, before: address }),
  };
}

/** The filters as text to compare, always in the same order. */
function addressOf(search: ManagementSearch): string {
  return JSON.stringify(claimFiltersOf(search));
}

function personIds(chips: ReturnType<typeof chipsOf>): string[] {
  return chips.flatMap((chip) => {
    if (chip.field !== "employee") return [];
    if (typeof chip.value === "string") return [chip.value];
    if (!Array.isArray(chip.value)) return [];
    return chip.value.filter((id): id is string => typeof id === "string");
  });
}
