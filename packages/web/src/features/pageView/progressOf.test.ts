import { expect, it } from "vitest";

import { progressOf } from "./progressOf";

it("gives 2 of 30 as a share of a fifteenth", () => {
  const progress = progressOf(2, 30);

  expect(progress).toMatchObject({ done: 2, total: 30 });
  expect(progress.share).toBeCloseTo(6.67, 2);
});

it.for([null, -3, "2", undefined])("counts %j as 0", (value) => {
  expect(progressOf(value, value)).toEqual({ done: 0, total: 0, share: 0 });
});

it("fills the bar when more is done than the total", () => {
  expect(progressOf(40, 30)).toEqual({ done: 40, total: 30, share: 100 });
});

it("leaves the bar empty when the total is 0", () => {
  expect(progressOf(2, 0)).toEqual({ done: 2, total: 0, share: 0 });
});
