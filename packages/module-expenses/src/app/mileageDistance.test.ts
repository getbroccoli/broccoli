import type {
  DrivingDistance,
  DrivingDistances,
  DrivingRoute,
} from "@getbroccoli/sdk/drivingDistances";
import { SYSTEM } from "#test/support";
import { expect, test } from "vitest";

import { mileageDistanceOperations } from "./mileageDistance";

const JOURNEY = { origin: "12 King Street, Manchester", destination: "4 Park Lane, Leeds" };

function drivingDistances(distance: DrivingDistance) {
  const asked: DrivingRoute[] = [];
  const handle: DrivingDistances = {
    available: () => Promise.resolve(true),
    between: (_ctx, route) => {
      asked.push(route);
      return Promise.resolve(distance);
    },
  };
  return { handle, asked };
}

test("gives the drive one way in miles with one decimal", async () => {
  const { handle, asked } = drivingDistances({
    status: "found",
    metres: 68_076,
    approximate: false,
  });

  const distance = await mileageDistanceOperations(handle).mileageDistance(SYSTEM, {
    ...JOURNEY,
    origin: `  ${JOURNEY.origin} `,
  });

  expect(distance).toEqual({ status: "distance_found", miles: "42.3" });
  expect(asked).toEqual([{ from: JOURNEY.origin, to: JOURNEY.destination }]);
});

test.each<[DrivingDistance, unknown]>([
  [
    { status: "found", metres: 1609, approximate: true },
    { status: "distance_found_for_loose_address_match", miles: "1.0" },
  ],
  [
    { status: "address_not_found", address: "from" },
    { status: "origin_not_found", miles: null },
  ],
  [
    { status: "address_not_found", address: "to" },
    { status: "destination_not_found", miles: null },
  ],
  [{ status: "no_route" }, { status: "no_driving_route", miles: null }],
  [{ status: "unavailable" }, { status: "distance_unavailable", miles: null }],
])("reads %j as %j", async (distance, view) => {
  const { handle } = drivingDistances(distance);

  expect(await mileageDistanceOperations(handle).mileageDistance(SYSTEM, JOURNEY)).toEqual(view);
});

test("refuses a missing or too long address without a lookup", async () => {
  const { handle, asked } = drivingDistances({ status: "no_route" });

  await expect(
    mileageDistanceOperations(handle).mileageDistance(SYSTEM, {
      origin: " ",
      destination: "a".repeat(201),
    }),
  ).rejects.toMatchObject({
    fieldErrors: [
      { field: "origin", code: "required" },
      { field: "destination", code: "too_long" },
    ],
  });
  expect(asked).toEqual([]);
});
