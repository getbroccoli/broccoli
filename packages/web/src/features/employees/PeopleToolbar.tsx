import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import { Button, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { t } from "@/i18n";
import { ListCount, SEARCH_MAX_LENGTH } from "@/lib/listPage";

import { EmployeeFilterBar } from "./EmployeeFilterBar";

type Props = {
  count?: { loaded?: number; more?: boolean };
  query: string | undefined;
  onQueryChange: (query: string | undefined) => void;
  fields: readonly FilterField[];
  chips: readonly FilterChip[];
  onFilterChange: (chips: FilterChip[]) => void;
  /** Whether People hides its custom field columns because they did not load. */
  customFieldsFailed: boolean;
  onRetryCustomFields: () => void;
  /** The toolbar's right side, which the chips take beside them. */
  actions?: ReactNode;
};

/** The left of the People toolbar: the filter field, which also searches, and a retry for missing columns. */
export function PeopleToolbar({
  count,
  query,
  onQueryChange,
  fields,
  chips,
  onFilterChange,
  customFieldsFailed,
  onRetryCustomFields,
  actions,
}: Props) {
  return (
    <>
      <EmployeeFilterBar
        fields={fields}
        chips={chips}
        onChange={onFilterChange}
        maxChips={MAX_LIST_FILTERS}
        search={{
          query,
          onFind: (text) => onQueryChange(text?.slice(0, SEARCH_MAX_LENGTH)),
          label: (text) => t("people.search.find", { text }),
        }}
        trailing={
          <>
            {count?.loaded !== undefined && (
              <ListCount
                loaded={count.loaded}
                more={count.more}
                label={t("people.person")}
                labelPlural={t("people.title")}
              />
            )}
            {actions}
          </>
        }
      />
      {customFieldsFailed && (
        <p
          role="alert"
          className="order-last flex basis-full items-center gap-2 text-sm text-muted-foreground"
        >
          {t("people.error.customFields")}
          <Button variant="link" size="sm" onClick={onRetryCustomFields}>
            {t("people.error.retry")}
          </Button>
        </p>
      )}
    </>
  );
}
