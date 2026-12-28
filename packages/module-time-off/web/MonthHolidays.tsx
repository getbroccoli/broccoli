import { weekdayDay } from "@getbroccoli/web-sdk/format";
import { Link } from "@getbroccoli/web-sdk/router";
import { cn } from "@getbroccoli/web-sdk/ui";

import { t } from "./i18n";
import type { MonthHoliday } from "./holidaysInMonth";
import { BANK_HOLIDAY_HATCH } from "./WhosOutGrid/bankHolidayHatch";

type Props = { holidays: readonly MonthHoliday[] };

/** The month's public holidays by name, beside the calendar that hatches them, and the way to all of them. */
export function MonthHolidays({ holidays }: Props) {
  return (
    <div className="flex gap-x-4 gap-y-1 pb-4 text-sm max-sm:flex-col sm:flex-wrap sm:items-center">
      <h3 className="flex items-center gap-2 text-muted-foreground">
        {holidays.length > 0 && (
          <span aria-hidden className={cn("h-3.5 w-6 border border-border", BANK_HOLIDAY_HATCH)} />
        )}
        {t(holidays.length > 0 ? "timeOff.holidays.title" : "timeOff.holidays.none")}
      </h3>
      {holidays.length > 0 && (
        <ul className="contents">
          {holidays.map(({ date, name, people, everyone }) => (
            <li key={`${date} ${name}`}>
              <span className="font-medium">{weekdayDay(date)}</span> {name}
              {!everyone && <span className="text-muted-foreground"> ({whoText(people)})</span>}
            </li>
          ))}
        </ul>
      )}
      <Link
        to="/holidays"
        className="text-muted-foreground underline underline-offset-4 max-sm:self-start"
      >
        {t("timeOff.holidays.all")}
      </Link>
    </div>
  );
}

/** One or two people by name, more as a count. */
function whoText(people: readonly string[]): string {
  return people.length > 2
    ? t("timeOff.holidays.people", { count: String(people.length) })
    : AND.format(people);
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });
