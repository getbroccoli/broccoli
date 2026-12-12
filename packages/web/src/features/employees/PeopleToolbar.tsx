import { TreeStructure } from "@phosphor-icons/react";
import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import {
  Button,
  type FilterChip,
  type FilterField,
  TableSearchField,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH } from "@/lib/listPage";

import { EmployeeFilterBar } from "./EmployeeFilterBar";

type Props = {
  query: string | undefined;
  onQueryChange: (query: string | undefined) => void;
  fields: readonly FilterField[];
  chips: readonly FilterChip[];
  onFilterChange: (chips: FilterChip[]) => void;
  /** Whether the People data proves the caller may read people, so the chart opens. */
  canOpenChart: boolean;
  onOpenChart: () => void;
  /** Whether People hides its custom field columns because they did not load. */
  customFieldsFailed: boolean;
  onRetryCustomFields: () => void;
};

/** The People list's toolbar: search, field filters and a retry for missing columns. */
export function PeopleToolbar({
  query,
  onQueryChange,
  fields,
  chips,
  onFilterChange,
  canOpenChart,
  onOpenChart,
  customFieldsFailed,
  onRetryCustomFields,
}: Props) {
  return (
    <>
      <EmployeeFilterBar
        fields={fields}
        chips={chips}
        onChange={onFilterChange}
        maxChips={MAX_LIST_FILTERS}
      >
        <TableSearchField
          query={query}
          onQueryChange={onQueryChange}
          label={t("people.search.label")}
          placeholder={t("people.search.placeholder")}
          maxLength={SEARCH_MAX_LENGTH}
        />
        {canOpenChart && (
          <Button variant="outline" size="sm" onClick={onOpenChart}>
            <TreeStructure aria-hidden />
            {t("people.orgChart.open")}
          </Button>
        )}
      </EmployeeFilterBar>
      {customFieldsFailed && (
        <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("people.error.customFields")}
          <Button variant="link" size="sm" onClick={onRetryCustomFields}>
            {t("people.error.retry")}
          </Button>
        </p>
      )}
    </>
  );
}
