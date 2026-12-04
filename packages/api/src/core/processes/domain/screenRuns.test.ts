import { expect, it } from "vitest";

import { createScreenRuns } from "./index";

it("returns the generated id of the screen run", () => {
  const runs = createScreenRuns(clock);
  expect(runs.start("ana")).toBe("run-1");
});

it("closes a screen run only once", () => {
  const runs = createScreenRuns(clock);
  const id = runs.start("ana");

  expect(runs.close("ana", id)).toBe(true);
  expect(runs.close("ana", id)).toBe(false);
});

it("keeps a screen run for its starter when someone else tries to close it", () => {
  const runs = createScreenRuns(clock);
  const id = runs.start("ana");

  expect(runs.close("sam", id)).toBe(false);
  expect(runs.close("ana", id)).toBe(true);
});

it.for([
  { elapsed: 24 * 60 * 60 * 1000 - 1, closed: true },
  { elapsed: 24 * 60 * 60 * 1000, closed: false },
])("checks expiry after $elapsed milliseconds of inactivity", ({ elapsed, closed }) => {
  let now = 0;
  const runs = createScreenRuns({ ...clock, now: () => new Date(now) });
  const id = runs.start("ana");

  now += elapsed;
  expect(runs.close("ana", id)).toBe(closed);
});

it("drops the oldest of a user's runs when they open a 21st", () => {
  const runs = runsWithSequentialIds();
  const first = runs.start("ana");
  const second = runs.start("ana");
  for (let i = 3; i <= 21; i++) runs.start("ana");

  expect(runs.close("ana", first)).toBe(false);
  expect(runs.close("ana", second)).toBe(true);
});

it("keeps another user's run when one user opens 21 runs", () => {
  const runs = runsWithSequentialIds();
  const samsRun = runs.start("sam");
  for (let i = 0; i < 21; i++) runs.start("ana");

  expect(runs.close("sam", samsRun)).toBe(true);
});

const clock = { now: () => new Date(0), newId: () => "run-1" };

function runsWithSequentialIds() {
  let sequence = 0;
  return createScreenRuns({ now: () => new Date(sequence), newId: () => String(++sequence) });
}
