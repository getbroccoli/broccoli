import { t } from "../i18n";

type DayOfYear = { month: number; day: number };

type Props = { value: DayOfYear; onChange: (value: DayOfYear) => void };

/** The last day to use carried-over days, which comes back every year, so never 29 February. */
export function DayOfYearField({ value: { month, day }, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{t("terms.edit.carryOver.useBy")}</span>
      <select
        aria-label={t("terms.edit.carryOver.day")}
        value={day}
        onChange={(event) => onChange({ month, day: Number(event.target.value) })}
        className={SELECT}
      >
        {Array.from({ length: daysIn(month) }, (_, index) => (
          <option key={index + 1} value={index + 1}>
            {index + 1}
          </option>
        ))}
      </select>
      <select
        aria-label={t("terms.edit.carryOver.month")}
        value={month}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange({ month: next, day: Math.min(day, daysIn(next)) });
        }}
        className={SELECT}
      >
        {Array.from({ length: 12 }, (_, index) => (
          <option key={index + 1} value={index + 1}>
            {MONTH.format(new Date(Date.UTC(2001, index)))}
          </option>
        ))}
      </select>
    </div>
  );
}

const SELECT =
  "h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

/** The days of a month in a year that is not a leap year. */
function daysIn(month: number): number {
  return new Date(Date.UTC(2001, month, 0)).getUTCDate();
}
