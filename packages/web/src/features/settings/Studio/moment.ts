import { t } from "@/i18n";

/** A time of day as a card says it: "16:20". */
export const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A moment as a card says it: "today 09:40", "Thu 15:52" or "27 Nov 15:52", in the browser's time zone. */
export function releaseMoment(value: string, now: Date, style: "short" | "long"): string {
  const moment = new Date(value);
  const time = TIME.format(moment);
  const daysAgo = calendarDaysAgo(moment, now);
  if (daysAgo === 0) return t("studio.moment.today", { time });
  if (daysAgo > 0 && daysAgo <= RECENT_DAYS) return `${WEEKDAY[style].format(moment)} ${time}`;
  return `${DAY.format(moment)} ${time}`;
}

/** A History row's moment: today's keeps its time, as that is what tells the newest rows apart. */
export function historyMoment(value: string, now: Date): string {
  const moment = new Date(value);
  return calendarDaysAgo(moment, now) === 0
    ? t("studio.moment.today", { time: TIME.format(moment) })
    : DAY.format(moment);
}

/** How many local calendar days ago a moment fell, so a time of day never changes the count. */
function calendarDaysAgo(moment: Date, now: Date): number {
  const momentDay = Date.UTC(moment.getFullYear(), moment.getMonth(), moment.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - momentDay) / DAY_MS);
}

/** How far back a moment still reads by its weekday; a week on, the date says more. */
const RECENT_DAYS = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

const WEEKDAY = {
  short: new Intl.DateTimeFormat("en-GB", { weekday: "short" }),
  long: new Intl.DateTimeFormat("en-GB", { weekday: "long" }),
};

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
