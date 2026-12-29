import { useQuery } from "@apollo/client/react";
import { utcDay, weekdayDayMonth } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";

import { PublicHolidaysDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Props = { calendar: string; year: number };

/** One calendar's public holidays in a year, marking those that fall on a weekend. */
export function HolidayList({ calendar, year }: Props) {
  const { data, error, refetch } = useQuery(PublicHolidaysDocument, {
    variables: { calendar, year },
  });
  if (error) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t("holidays.failed")}{" "}
        <Button variant="link" onClick={() => void refetch()}>
          {t("holidays.retry")}
        </Button>
      </p>
    );
  }
  if (!data) return null;
  if (data.publicHolidays.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("holidays.noDates", { year: String(year) })}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {data.publicHolidays.map(({ date, name }) => (
        <li key={date} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5">
          <time dateTime={date} className="w-full shrink-0 sm:w-52 text-sm text-muted-foreground">
            {weekdayDayMonth(date)}
          </time>
          <span className="min-w-0 flex-1 text-sm font-medium">{name}</span>
          {isWeekend(date) && (
            <span className="text-[13px] text-muted-foreground">{t("holidays.weekend")}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function isWeekend(date: string): boolean {
  return [0, 6].includes(utcDay(date).getUTCDay());
}
