import { useState } from "react";
import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import { Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import type { EmployeeValueCell_ValueFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type EmployeeFieldKey, fieldLabel, valuesLabel } from "./employeeFields";
import { EmployeeValuePopover } from "./EmployeeValuePopover";
import { FlagPill } from "./FlagPill";
import { NotSet } from "./NotSet";

type Props = {
  employeeId: string;
  employeeName: string;
  field: EmployeeFieldKey;
  value: EmployeeValueCell_ValueFragment;
  /** Whether an empty value is why Approve leaves the import employee out. */
  missing?: boolean;
};

/**
 * One value of an import employee, or an amber pill while its sources disagree; a click
 * opens the popover to pick or type it. Owns the `EmployeeValueCell_value` fragment, which
 * parents spread with `@unmask`: a value has no id of its own to read it from the cache by.
 */
export function EmployeeValueCell({
  employeeId,
  employeeName,
  field,
  value,
  missing = false,
}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t("setup.review.valueLabel", {
              field: fieldLabel(field),
              name: employeeName,
              value: value.conflict
                ? valuesLabel(field, value.options.length)
                : (displayed(field, value.value) ?? t("setup.review.notSet")),
            })}
            className="max-w-full truncate rounded-sm text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
        }
      >
        {value.conflict ? (
          <FlagPill>{valuesLabel(field, value.options.length)}</FlagPill>
        ) : (
          shown(field, value.value, missing)
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        className="w-[380px] max-w-[calc(100vw-2rem)] gap-4 rounded-xl p-5"
      >
        {open && (
          <EmployeeValuePopover
            employeeId={employeeId}
            employeeName={employeeName}
            field={field}
            value={value}
            onDone={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The value as review shows it: a start date formatted, the rest as they are. */
function displayed(field: EmployeeFieldKey, value: string | null): string | null {
  return field === "startDate" ? formatCalendarDate(value) : value;
}

function shown(field: EmployeeFieldKey, value: string | null, missing: boolean) {
  if (value === null) {
    return <NotSet missing={missing} />;
  }
  return field === "startDate" ? (
    <span className="text-foreground/80 tabular-nums">{displayed(field, value)}</span>
  ) : (
    value
  );
}
