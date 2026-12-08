import { ArrowsInSimple, ArrowsOutSimple, CaretDown } from "@phosphor-icons/react";
import { useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import { EmployeeSearch } from "../EmployeePicker";
import type { PersonOption } from "../PersonSearch";

type Props = {
  /** The focused person's id, or null when the whole chart is shown. */
  focusId: string | null;
  /** The focused person's name, or null when the whole chart is shown. */
  focusName: string | null;
  onFocus: (id: string) => void;
  onAll: () => void;
  onCollapse: () => void;
  onExpandAll: () => void;
};

/** The chart's toolbar: pick a focus, return to All, and open or close the focused branch. */
export function OrgChartToolbar({
  focusId,
  focusName,
  onFocus,
  onAll,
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
    <div className="flex flex-wrap items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button size="sm" variant="outline" />}>
          <span className="max-w-56 truncate">
            {focusName === null
              ? t("people.orgChart.focus.all")
              : t("people.orgChart.focus.person", { name: focusName })}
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
      <Button size="sm" variant="outline" onClick={onCollapse}>
        <ArrowsInSimple size={14} aria-hidden />
        {t("people.orgChart.collapse")}
      </Button>
      <Button size="sm" variant="outline" onClick={onExpandAll}>
        <ArrowsOutSimple size={14} aria-hidden />
        {t("people.orgChart.expandAll")}
      </Button>
    </div>
  );
}
