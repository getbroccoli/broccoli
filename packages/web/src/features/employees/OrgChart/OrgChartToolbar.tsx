import { ArrowsInSimple, ArrowsOutSimple, CaretDown } from "@phosphor-icons/react";
import { useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { EmployeeSearch } from "../EmployeePicker";
import type { DepartmentColour } from "../departmentColour";
import { DepartmentFilter } from "../DepartmentFilter";
import type { PersonOption } from "../PersonSearch";

type Props = {
  /** The focused person's id, or null when the whole chart is shown. */
  focusId: string | null;
  /** The focused person's name, or null when the whole chart is shown. */
  focusName: string | null;
  onFocus: (id: string) => void;
  onAll: () => void;
  /** Every department, so the chart's filter offers the same departments as People's. */
  departments: readonly { id: string; name: string }[];
  /** Whether the departments still load, so the filter doesn't name a picked one unavailable yet. */
  departmentsLoading: boolean;
  /** Each department's colour, so the picked one colours the control as its chip does. */
  colourById: ReadonlyMap<string, DepartmentColour>;
  /** The department the chart dims everyone outside of; undefined for all of them. */
  departmentId: string | undefined;
  onDepartmentChange: (department: string | undefined) => void;
  onCollapse: () => void;
  onExpandAll: () => void;
};

/** The chart's toolbar: pick a focus and a department, and open or close the focused branch. */
export function OrgChartToolbar({
  focusId,
  focusName,
  onFocus,
  onAll,
  departments,
  departmentsLoading,
  colourById,
  departmentId,
  onDepartmentChange,
  onCollapse,
  onExpandAll,
}: Props) {
  const [open, setOpen] = useState(false);
  const pick = (person: PersonOption | null) => {
    setOpen(false);
    if (person) {
      onFocus(person.id);
    } else {
      onAll();
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              size="sm"
              variant="outline"
              className="min-w-0 flex-1 shrink justify-start sm:flex-none"
            />
          }
        >
          <span className="shrink-0 text-[12.5px] font-normal text-muted-foreground">
            {t("people.orgChart.focus")}
          </span>
          <span className="max-w-56 min-w-0 truncate font-semibold">
            {focusName ?? t("people.orgChart.all")}
          </span>
          <CaretDown size={12} aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <EmployeeSearch
            label={t("people.orgChart.focus")}
            noneLabel={t("people.orgChart.all")}
            selectedId={focusId ?? ""}
            onPick={pick}
          />
        </PopoverContent>
      </Popover>
      <DepartmentFilter
        className="min-w-0 flex-1 sm:flex-none"
        departments={departments}
        departmentsLoading={departmentsLoading}
        colourById={colourById}
        value={departmentId}
        onChange={onDepartmentChange}
      />
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="outline" onClick={onCollapse}>
          <ArrowsInSimple size={14} aria-hidden className="sm:hidden" />
          <span className="sr-only sm:not-sr-only">{t("people.orgChart.collapse")}</span>
        </Button>
        <Button size="sm" variant="outline" onClick={onExpandAll}>
          <ArrowsOutSimple size={14} aria-hidden className="sm:hidden" />
          <span className="sr-only sm:not-sr-only">{t("people.orgChart.expandAll")}</span>
        </Button>
      </div>
    </div>
  );
}
