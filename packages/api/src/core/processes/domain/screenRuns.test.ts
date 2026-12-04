import { expect, it } from "vitest";

import { createScreenRuns } from "./index";

it("returns the screen run with its generated id", () => {
  const runs = createScreenRuns(clock);
  expect(runs.start(dispatch)).toEqual({ ...dispatch, id: "run-1" });
});

it("closes a screen run only once", () => {
  const runs = createScreenRuns(clock);
  const { id } = runs.start(dispatch);

  expect(runs.close(dispatch.userId, id)).toBe(true);
  expect(runs.close(dispatch.userId, id)).toBe(false);
});

it("keeps a screen run for its starter when someone else tries to close it", () => {
  const runs = createScreenRuns(clock);
  const { id } = runs.start(dispatch);

  expect(runs.close("sam", id)).toBe(false);
  expect(runs.close(dispatch.userId, id)).toBe(true);
});

it.for([
  { elapsed: 24 * 60 * 60 * 1000 - 1, closed: true },
  { elapsed: 24 * 60 * 60 * 1000, closed: false },
])("checks expiry after $elapsed milliseconds of inactivity", ({ elapsed, closed }) => {
  let now = 0;
  const runs = createScreenRuns({ ...clock, now: () => new Date(now) });
  const { id } = runs.start(dispatch);

  now += elapsed;
  expect(runs.close(dispatch.userId, id)).toBe(closed);
});

const clock = { now: () => new Date(0), newId: () => "run-1" };
const dispatch = {
  moduleId: "acme.fleet",
  processKey: "dispatch",
  stepKey: "board",
  userId: "ana",
  subject: { recordType: "acme.fleet.Job", recordId: "job-1" },
};
