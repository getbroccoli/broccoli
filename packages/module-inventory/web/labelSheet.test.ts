import { expect, it } from "vitest";

import { committedStart, labelSlots, previewZoom, slotBox, startEntry } from "./labelSheet";

const PER_SHEET = 21;

it("puts three labels in the first three places of one sheet", () => {
  const sheets = labelSlots(3, 1, PER_SHEET);

  expect(sheets).toHaveLength(1);
  expect(sheets[0]?.slice(0, 3)).toEqual([0, 1, 2]);
  expect(sheets[0]?.slice(3).every((slot) => slot === null)).toBe(true);
});

it("continues onto a second sheet when the first sheet runs out", () => {
  const fromTwenty = labelSlots(3, 20, PER_SHEET);
  const twentyFive = labelSlots(25, 1, PER_SHEET);

  expect(fromTwenty).toHaveLength(2);
  expect(fromTwenty[0]?.[18]).toBeNull();
  expect(fromTwenty[0]?.slice(19)).toEqual([0, 1]);
  expect(fromTwenty[1]?.[0]).toBe(2);
  expect(fromTwenty[1]?.slice(1).every((slot) => slot === null)).toBe(true);
  expect(twentyFive).toHaveLength(2);
  expect(twentyFive[0]?.[20]).toBe(20);
  expect(twentyFive[1]?.slice(0, 4)).toEqual([21, 22, 23, 24]);
});

it("clamps the starting place to the sheet", () => {
  expect(labelSlots(1, 0, PER_SHEET)[0]?.[0]).toBe(0);
  expect(labelSlots(1, 22, PER_SHEET)[0]?.[20]).toBe(0);
  expect(labelSlots(1, 22, PER_SHEET)[0]?.[0]).toBeNull();
  expect(labelSlots(1, Number.NaN, PER_SHEET)[0]?.[0]).toBe(0);
});

it("keeps an emptied start field empty so the next digit replaces it", () => {
  expect(startEntry("")).toEqual({ text: "", startAt: 1 });
  expect(startEntry("2")).toEqual({ text: "2", startAt: 2 });
  expect(startEntry("20")).toEqual({ text: "20", startAt: 20 });
});

it("shows the clamped place once editing finishes", () => {
  expect(committedStart("")).toBe("1");
  expect(committedStart("22")).toBe("21");
  expect(committedStart("20")).toBe("20");
});

it("shrinks the preview until one whole sheet fits the frame", () => {
  const wide = (210 / 25.4) * 96;
  const tall = (297 / 25.4) * 96;

  expect(previewZoom(wide, tall)).toBe(1);
  expect(previewZoom(wide / 2, tall)).toBeCloseTo(0.5);
  expect(previewZoom(wide, tall / 2)).toBeCloseTo(0.5);
  expect(previewZoom(wide / 2, tall / 4)).toBeCloseTo(0.25);
  expect(previewZoom(0, tall)).toBe(1);
});

it("places the first label of the second row under the first column", () => {
  expect(slotBox(0)).toEqual({ left: "7.25mm", top: "15.15mm" });
  expect(slotBox(1)).toEqual({ left: "73.29mm", top: "15.15mm" });
  expect(slotBox(3)).toEqual({ left: "7.25mm", top: "53.25mm" });
});
