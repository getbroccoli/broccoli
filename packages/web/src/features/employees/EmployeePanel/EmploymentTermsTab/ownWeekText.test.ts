import { expect, it } from "vitest";

import {
  ownWeekSavedToast,
  ownWeekSaveLine,
  termsWeekSavedToast,
  termsWeekSaveLine,
} from "./ownWeekText";

it("explains giving a person their own week from a future date", () => {
  expect(
    ownWeekSaveLine({
      firstName: "Sam",
      startDate: "2026-12-01",
      notes: [],
      alreadyOwn: false,
    }),
  ).toBe("Saving gives Sam their own working week from 1 Dec 2026.");
});

it("explains changing a person's own week from a future date", () => {
  expect(
    ownWeekSaveLine({
      firstName: "Sam",
      startDate: "2026-12-01",
      notes: [],
      alreadyOwn: true,
    }),
  ).toBe("Saving changes Sam’s own working week from 1 Dec 2026.");
});

it("adds what modules say giving an own week does", () => {
  expect(
    ownWeekSaveLine({
      firstName: "Sam",
      startDate: "2026-11-09",
      alreadyOwn: false,
      notes: ["Sam’s allowance is worked out again from that date."],
    }),
  ).toBe(
    "Saving gives Sam their own working week from 9 Nov 2026. Sam’s allowance is worked out again from that date.",
  );
});

it("explains returning to the terms' week from a future date", () => {
  expect(
    termsWeekSaveLine({
      firstName: "Sam",
      termsName: "England and Wales",
      startDate: "2027-01-04",
      notes: [],
    }),
  ).toBe("Saving puts Sam back on England and Wales’s working week from 4 Jan 2027.");
});

it("adds what modules say a return to the terms' week does", () => {
  expect(
    termsWeekSaveLine({
      firstName: "Sam",
      termsName: "England and Wales",
      startDate: "2026-11-09",
      notes: ["Sam’s allowance is worked out again from that date."],
    }),
  ).toBe(
    "Saving puts Sam back on England and Wales’s working week from 9 Nov 2026. Sam’s allowance is worked out again from that date.",
  );
});

it("names the person whose own week was saved", () => {
  expect(ownWeekSavedToast("Sam")).toBe("Sam’s own working week saved.");
});

it("names the person, terms and date after returning to the terms' week", () => {
  expect(
    termsWeekSavedToast({
      firstName: "Sam",
      termsName: "England and Wales",
      startDate: "2027-01-04",
    }),
  ).toBe("Sam is back on England and Wales’s week from 4 Jan 2027.");
});
