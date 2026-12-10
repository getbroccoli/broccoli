import { expect, it } from "vitest";

import { releaseMoment } from "./moment";

// Friday 4 December 2026, local time.
const now = new Date(2026, 11, 4, 15, 40);

it("shows a moment from today as today and its time", () => {
  const moment = new Date(2026, 11, 4, 9, 40).toISOString();

  expect(releaseMoment(moment, now, "short")).toBe("today 09:40");
});

it("shows a moment from earlier this week by its short weekday", () => {
  const moment = new Date(2026, 11, 3, 15, 52).toISOString();

  expect(releaseMoment(moment, now, "short")).toBe("Thu 15:52");
});

it("spells the weekday out in the long style", () => {
  const moment = new Date(2026, 11, 3, 15, 52).toISOString();

  expect(releaseMoment(moment, now, "long")).toBe("Thursday 15:52");
});

it("shows a moment a week or more ago by its day and month", () => {
  const moment = new Date(2026, 10, 27, 15, 52).toISOString();

  expect(releaseMoment(moment, now, "short")).toBe("27 Nov 15:52");
  expect(releaseMoment(moment, now, "long")).toBe("27 Nov 15:52");
});
