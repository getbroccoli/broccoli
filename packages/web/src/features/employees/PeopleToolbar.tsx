import { TreeStructure } from "@phosphor-icons/react";
import { Button, TableSearchField } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH } from "@/lib/listPage";

import { type DepartmentColour } from "./departmentColour";
import { DepartmentFilter } from "./DepartmentFilter";

type Props = {
  query: string | undefined;
  onQueryChange: (query: string | undefined) => void;
  departments: readonly { id: string; name: string }[];
  /** Whether the departments still load, so the filter doesn't name a saved one unavailable yet. */
  departmentsLoading: boolean;
  colourById: ReadonlyMap<string, DepartmentColour>;
  department: string | undefined;
  onDepartmentChange: (department: string | undefined) => void;
  /** Whether the People data proves the caller may read people, so the chart opens. */
  canOpenChart: boolean;
  onOpenChart: () => void;
  /** Whether People hides its custom field columns because they did not load. */
  customFieldsFailed: boolean;
  onRetryCustomFields: () => void;
};

/** The People list's toolbar: search, the department filter and a retry for missing columns. */
export function PeopleToolbar({
  query,
  onQueryChange,
  departments,
  departmentsLoading,
  colourById,
  department,
  onDepartmentChange,
  canOpenChart,
  onOpenChart,
  customFieldsFailed,
  onRetryCustomFields,
}: Props) {
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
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
        <DepartmentFilter
          departments={departments}
          departmentsLoading={departmentsLoading}
          colourById={colourById}
          value={department}
          onChange={onDepartmentChange}
        />
      </div>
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
