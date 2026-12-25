import { calendarDayOf } from "@getbroccoli/web-sdk/format";

const CHECK_MS = 60_000;

/**
 * Calls `read` once each time London's day changes, the day the server takes as today, and returns
 * a way to stop. The clock it reads is a minute behind, so a server slightly slower than this
 * device has passed midnight too.
 */
export function onNewDay(read: () => void): () => void {
  const dayNow = () => calendarDayOf(new Date(Date.now() - CHECK_MS), "Europe/London");
  let day = dayNow();
  const timer = setInterval(() => {
    const now = dayNow();
    if (now === day) return;
    day = now;
    read();
  }, CHECK_MS);
  return () => clearInterval(timer);
}
