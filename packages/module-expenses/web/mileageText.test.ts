import { expect, it } from "vitest";

import {
  claimedMilesText,
  type DrivingDistance,
  drivingDistanceText,
  mapsUrl,
  mileageLineLabel,
} from "./mileageText";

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

const FOUND: DrivingDistance = { status: "DISTANCE_FOUND", miles: "42.3" };
const UNSURE: DrivingDistance = { ...FOUND, status: "DISTANCE_FOUND_FOR_LOOSE_ADDRESS_MATCH" };
const NO_ROUTE: DrivingDistance = { status: "NO_DRIVING_ROUTE", miles: null };

it("doubles Google's miles for a return journey", () => {
  expect(drivingDistanceText(FOUND, false)).toBe("Google Maps says 42.3 miles.");
  expect(drivingDistanceText(FOUND, true)).toBe("Google Maps says 84.6 miles there and back.");
});

it("says when Google wasn't sure about an address", () => {
  expect(drivingDistanceText(UNSURE, true)).toBe(
    "Google Maps says 84.6 miles there and back, but it wasn’t sure about an address.",
  );
});

it("asks for the miles when Google has no distance", () => {
  expect(drivingDistanceText(NO_ROUTE, true)).toBe(
    "Google Maps found no driving route. Type the miles.",
  );
});

it("shows the approver Google's miles when the claimed ones differ by a mile or more", () => {
  const claimed = (miles: string) => claimedMilesText(FOUND, { miles, returnJourney: true });

  expect(claimed("120.0")).toBe("Google Maps says 84.6 miles, claimed 120.");
  expect(claimed("85.5")).toBeNull();
});

it("counts a gap of exactly one mile", () => {
  const found: DrivingDistance = { ...FOUND, miles: "32.8" };

  expect(claimedMilesText(found, { miles: "31.8", returnJourney: false })).toBe(
    "Google Maps says 32.8 miles, claimed 31.8.",
  );
});

it.each([UNSURE, NO_ROUTE])("does not compare the claimed miles with $status", (distance) => {
  expect(claimedMilesText(distance, { miles: "120.0", returnJourney: false })).toBeNull();
});

it("links a journey's route on Google Maps", () => {
  expect(mapsUrl({ origin: "1 High St & Co", destination: "Leeds", vehicle: "MOTORCYCLE" })).toBe(
    "https://www.google.com/maps/dir/?api=1&origin=1+High+St+%26+Co&destination=Leeds&travelmode=driving",
  );
  expect(mapsUrl({ origin: "York", destination: "Leeds", vehicle: "BICYCLE" })).toContain(
    "travelmode=bicycling",
  );
});
