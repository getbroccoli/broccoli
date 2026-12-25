import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { onNewDay } from "./onNewDay";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("reads once after London's midnight, on each new day", () => {
  // 23:30 in London, where summer time is an hour ahead of UTC.
  vi.setSystemTime("2026-07-14T22:30:00Z");
  const read = vi.fn();
  const stop = onNewDay(read);

  vi.advanceTimersByTime(30 * MINUTE);
  expect(read).not.toHaveBeenCalled();
  vi.advanceTimersByTime(3 * MINUTE);
  expect(read).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(24 * 60 * MINUTE);
  expect(read).toHaveBeenCalledTimes(2);
  stop();
});

it("reads nothing once stopped", () => {
  vi.setSystemTime("2026-12-31T23:59:00Z");
  const read = vi.fn();

  onNewDay(read)();
  vi.advanceTimersByTime(60 * MINUTE);

  expect(read).not.toHaveBeenCalled();
});

const MINUTE = 60_000;
