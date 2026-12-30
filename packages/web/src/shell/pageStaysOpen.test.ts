import { expect, it } from "vitest";

import { pageStaysOpen } from "./pageStaysOpen";

const LIST = ["app", "/people"];
const PERSON = [...LIST, "/people/amara"];

it("keeps the page when a panel opens over it or closes", () => {
  expect(pageStaysOpen(LIST, PERSON, true)).toBe(true);
  expect(pageStaysOpen(PERSON, LIST, false)).toBe(true);
});

it("keeps the page when its panel moves on to another record", () => {
  expect(pageStaysOpen(PERSON, [...LIST, "/people/sam"], true)).toBe(true);
});

it("changes the page between two without a panel", () => {
  expect(pageStaysOpen(["app", "/inventory"], ["app", "/inventory/assets/1"], false)).toBe(false);
});

it("changes the page when a panel opens over another one", () => {
  expect(pageStaysOpen(["app", "/"], PERSON, true)).toBe(false);
});
