import { HolidayCalendarPicker } from "@getbroccoli/web-sdk/terms";
import { MapPin } from "@phosphor-icons/react";

import { t } from "../i18n";

type Props = {
  locations: readonly { name: string; peopleCount: number }[];
  /** Null until the AI could tell or the owner picked. */
  calendarOf: (name: string) => string | null;
  /** Whether Broccoli is still reading the names. */
  checking: boolean;
  onPick: (name: string, calendar: string) => void;
  /** People without a location, who have a calendar of their own. */
  withoutLocation: { peopleCount: number; calendar: string; onPick: (calendar: string) => void };
};

/** Each location's public holidays, a row per location with its calendar. */
export function LocationCalendars({
  locations,
  calendarOf,
  checking,
  onPick,
  withoutLocation,
}: Props) {
  return (
    <ul className="grid overflow-hidden rounded-xl border border-border">
      {locations.map(({ name, peopleCount }) => {
        const calendar = calendarOf(name);
        return (
          <li key={name} className={ROW} data-missing={calendar === null || undefined}>
            <MapPin size={16} aria-hidden className="shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-[1_1_120px] flex-col">
              <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                {name}
                {!checking && !calendar && (
                  <span className="rounded-full bg-amber-100 px-2 py-px text-[11px] font-semibold text-amber-800">
                    {t("setup.timeOff.pleaseChoose")}
                  </span>
                )}
              </span>
              <span className="text-[13px] text-muted-foreground">{peopleOf(peopleCount)}</span>
            </span>
            <HolidayCalendarPicker
              label={t("setup.timeOff.locationCalendar", { location: name })}
              value={calendar}
              onChange={(next) => onPick(name, next)}
            />
          </li>
        );
      })}
      {withoutLocation.peopleCount > 0 && (
        <li className={ROW}>
          <MapPin size={16} aria-hidden className="shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-[1_1_120px] flex-col">
            <span className="text-sm font-semibold">{t("setup.timeOff.noLocation")}</span>
            <span className="text-[13px] text-muted-foreground">
              {peopleOf(withoutLocation.peopleCount)}
            </span>
          </span>
          <HolidayCalendarPicker
            label={t("setup.timeOff.noLocationCalendar")}
            value={withoutLocation.calendar}
            onChange={withoutLocation.onPick}
          />
        </li>
      )}
    </ul>
  );
}

const ROW =
  "-mt-px flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-3.5 py-2.5";

function peopleOf(count: number): string {
  return count === 1
    ? t("setup.timeOff.peopleOne")
    : t("setup.timeOff.people", { count: String(count) });
}
