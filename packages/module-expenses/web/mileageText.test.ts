import { expect, it } from "vitest";

import { crossesHigherRate, mileageLineLabel } from "./mileageText";

it("says a journey crosses the higher rate when it starts under 10,000 miles and ends over it", () => {
  expect(crossesHigherRate("9880.0", "10031.0")).toBe(true);
});

it("says a journey does not cross the higher rate when it starts at the cap", () => {
  expect(crossesHigherRate("10000.0", "10151.0")).toBe(false);
});

it("says a journey does not cross the higher rate when it stays under 10,000 miles", () => {
  expect(crossesHigherRate("9000.0", "9500.0")).toBe(false);
});

it("says a journey does not cross the higher rate when it lands on 10,000 miles", () => {
  expect(crossesHigherRate("9999.9", "10000.0")).toBe(false);
});

it("says a long journey that crosses 10,000 still counts as crossing", () => {
  expect(crossesHigherRate("9880.0", "109879.9")).toBe(true);
});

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
