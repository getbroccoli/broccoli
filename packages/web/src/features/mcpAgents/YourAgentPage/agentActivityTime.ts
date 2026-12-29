import { addDays, calendarDayOf } from "@getbroccoli/web-sdk/format";

import { ACTIVITY_RETENTION_MS } from "./agentActivityPage";

const JUST_NOW_MS = 60_000;

/** A call's time: "Just now", "17:21", "Yesterday, 18:40" or "12 Dec, 14:20". */
export function agentActivityTime(calledAt: string, now: Date, timeZone?: string): string {
  const called = new Date(calledAt);
  if (now.getTime() - called.getTime() < JUST_NOW_MS) return "Just now";
  const day = calendarDayOf(called, timeZone);
  const today = calendarDayOf(now, timeZone);
  if (day === today) return format(called, TIME, timeZone);
  if (day === addDays(today, -1)) {
    return `Yesterday, ${format(called, TIME, timeZone)}`;
  }
  return format(called, DATE_AND_TIME, timeZone);
}

/** When something was last used, inside a sentence: "today, 17:21", "yesterday, 18:40" or "2 Dec". */
export function lastUsedTime(usedAt: string, now: Date, timeZone?: string): string {
  const used = new Date(usedAt);
  if (now.getTime() - used.getTime() < JUST_NOW_MS) return "just now";
  const day = calendarDayOf(used, timeZone);
  const today = calendarDayOf(now, timeZone);
  if (day === today) return `today, ${format(used, TIME, timeZone)}`;
  if (day === addDays(today, -1)) return `yesterday, ${format(used, TIME, timeZone)}`;
  return format(used, DATE, timeZone);
}

/** A call's exact time to the second: "17:18:42". */
export function agentActivityExactTime(calledAt: string, timeZone?: string): string {
  return format(new Date(calledAt), EXACT_TIME, timeZone);
}

/** A call's exact date and time to the second: "12 Dec, 17:18:42". */
export function agentActivityExactDateTime(calledAt: string, timeZone?: string): string {
  return format(new Date(calledAt), DATE_AND_TIME_SECONDS, timeZone);
}

/** Whether a row's calls span more than one local calendar day. */
export function agentActivitySpansDays(
  calls: readonly { calledAt: string }[],
  timeZone?: string,
): boolean {
  const [first] = calls;
  if (!first) return false;
  const firstDay = calendarDayOf(new Date(first.calledAt), timeZone);
  return calls.some(({ calledAt }) => calendarDayOf(new Date(calledAt), timeZone) !== firstDay);
}

/**
 * Milliseconds until any visible call's readable time can change: the next "Just now" expiry,
 * the next 30-day retention expiry, else the next local midnight. Null without calls.
 */
export function agentActivityNextTimeChange(
  calls: readonly { calledAt: string }[],
  now: Date,
): number | null {
  if (calls.length === 0) return null;
  const nowMs = now.getTime();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  let next = midnight - nowMs;
  for (const { calledAt } of calls) {
    const calledMs = new Date(calledAt).getTime();
    const expiresAt = calledMs + JUST_NOW_MS;
    if (expiresAt > nowMs) next = Math.min(next, expiresAt - nowMs);
    const retentionExpiresAt = calledMs + ACTIVITY_RETENTION_MS;
    if (retentionExpiresAt > nowMs) next = Math.min(next, retentionExpiresAt - nowMs);
  }
  return next;
}

const TIME: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

const DATE_AND_TIME: Intl.DateTimeFormatOptions = {
  ...DATE,
  ...TIME,
};

const EXACT_TIME: Intl.DateTimeFormatOptions = {
  ...TIME,
  second: "2-digit",
};

const DATE_AND_TIME_SECONDS: Intl.DateTimeFormatOptions = {
  ...DATE,
  ...EXACT_TIME,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function format(date: Date, options: Intl.DateTimeFormatOptions, timeZone?: string): string {
  const key = `${timeZone ?? ""}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      ...options,
      ...(timeZone ? { timeZone } : {}),
    });
    formatters.set(key, formatter);
  }
  return formatter.format(date);
}
