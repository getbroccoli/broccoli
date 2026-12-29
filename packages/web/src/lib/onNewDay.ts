import { calendarDayOf } from "@getbroccoli/web-sdk/format";

const CHECK_MS = 60_000;

/** How far a device's clock may run ahead of the server's. */
const CLOCK_MARGIN_MS = 5 * 60_000;

/**
 * Calls `read` once each time London's day changes, the day the server takes as today, and returns
 * a way to stop. It waits five minutes past midnight, so the server has passed it too when this
 * device's clock runs ahead.
 */
export function onNewDay(read: () => void): () => void {
  const dayNow = () => calendarDayOf(new Date(Date.now() - CLOCK_MARGIN_MS), "Europe/London");
  let day = dayNow();
  const timer = setInterval(() => {
    const now = dayNow();
    if (now === day) return;
    day = now;
    read();
  }, CHECK_MS);
  return () => clearInterval(timer);
}
