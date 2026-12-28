import { weekdayDay } from "@getbroccoli/web-sdk/format";
import { Link } from "@getbroccoli/web-sdk/router";

import { t } from "./i18n";
import type { MonthHoliday } from "./holidaysInMonth";

type Props = { holidays: readonly MonthHoliday[] };

/** The month's public holidays by name, beside the calendar that hatches them, and the way to all of them. */
export function MonthHolidays({ holidays }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-4 text-sm">
      <h3 className="flex items-center gap-2 text-muted-foreground">
        <span
          aria-hidden
          className="size-4 rounded border border-border bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)]"
        />
        {t(holidays.length > 0 ? "timeOff.holidays.title" : "timeOff.holidays.none")}
      </h3>
      {holidays.length > 0 && (
        <ul className="contents">
          {holidays.map(({ date, name, people, everyone }) => (
            <li key={`${date} ${name}`}>
              <span className="font-medium">{weekdayDay(date)}</span> {name}
              {!everyone && (
                <span className="text-muted-foreground">
                  {" "}
                  {t(people === 1 ? "timeOff.holidays.forOne" : "timeOff.holidays.forSome", {
                    count: String(people),
                  })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <Link to="/holidays" className="text-muted-foreground underline underline-offset-4">
        {t("timeOff.holidays.all")}
      </Link>
    </div>
  );
}
