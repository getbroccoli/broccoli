import { useQuery } from "@apollo/client/react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { companyToday, HolidayCalendarPicker } from "@getbroccoli/web-sdk/terms";
import { Button } from "@getbroccoli/web-sdk/ui";

import { MyHolidayCalendarDocument, PublicHolidaysDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { HolidayList } from "./HolidayList";

/** The public holidays of any country or region, a year at a time; opens on the viewer's own. */
export function HolidaysPage() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const [picked, setPicked] = useState<string | null>(null);
  const thisYear = Number(companyToday().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const { data, error } = useQuery(MyHolidayCalendarDocument);
  const calendar = picked ?? data?.myHolidayCalendar ?? null;
  const { data: listed } = useQuery(PublicHolidaysDocument, {
    variables: { calendar: calendar ?? "", year },
    skip: !calendar,
  });
  // The arrows stop at the first year without dates, on either side.
  const pastDates = listed?.publicHolidays.length === 0;

  return (
    <>
      <PageHeader
        title={t("holidays.title")}
        description={t("holidays.description")}
        // No menu entry opens this page, so nothing else leads back to where the link to it was.
        actions={
          canGoBack && (
            <Button variant="outline" onClick={() => router.history.back()}>
              <CaretLeft aria-hidden />
              {t("holidays.back")}
            </Button>
          )
        }
      />
      <div className="flex max-w-2xl flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <HolidayCalendarPicker
            label={t("holidays.calendar")}
            value={calendar}
            onChange={setPicked}
          />
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon-sm"
              className="aria-disabled:opacity-50"
              aria-label={t("holidays.previousYear")}
              disabled={pastDates && year < thisYear}
              focusableWhenDisabled
              onClick={() => setYear(year - 1)}
            >
              <CaretLeft aria-hidden />
            </Button>
            <h2 aria-live="polite" className="text-[15px] font-medium tabular-nums">
              {year}
            </h2>
            <Button
              variant="outline"
              size="icon-sm"
              className="aria-disabled:opacity-50"
              aria-label={t("holidays.nextYear")}
              disabled={pastDates && year > thisYear}
              focusableWhenDisabled
              onClick={() => setYear(year + 1)}
            >
              <CaretRight aria-hidden />
            </Button>
          </div>
        </div>
        {calendar && <HolidayList calendar={calendar} year={year} />}
        {error && !calendar && (
          <p role="alert" className="text-sm text-muted-foreground">
            {t("holidays.ownFailed")}
          </p>
        )}
      </div>
    </>
  );
}
