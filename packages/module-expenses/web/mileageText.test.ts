import { expect, it } from "vitest";

import { mileageLineLabel } from "./mileageText";

it("labels a car journey in the first band as miles up to 10,000", () => {
  expect(mileageLineLabel("FIRST", "120.0", "CAR_OR_VAN")).toBe(
    "120 miles, up to 10,000 this tax year",
  );
});

it("labels a car journey in the higher band as miles after 10,000", () => {
  expect(mileageLineLabel("ABOVE", "31.0", "CAR_OR_VAN")).toBe("31 miles, after 10,000");
});

it("labels a car journey's passenger miles", () => {
  expect(mileageLineLabel("PASSENGER", "20.0", "CAR_OR_VAN")).toBe("20 passenger miles");
});

it("leaves a motorcycle's first band plain", () => {
  expect(mileageLineLabel("FIRST", "10.0", "MOTORCYCLE")).toBe("10 miles");
});

it("leaves a bicycle's first band plain", () => {
  expect(mileageLineLabel("FIRST", "10.0", "BICYCLE")).toBe("10 miles");
});
