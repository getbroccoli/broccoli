import { invalidInput } from "@getbroccoli/sdk";
import type { DrivingDistance, DrivingDistances } from "@getbroccoli/sdk/drivingDistances";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { MAX_TEXT_LENGTH, milesFromMetres } from "../domain";

/** Google's driving distance one way, or why there is none. */
export interface MileageDistanceView {
  status:
    | "distance_found"
    | "distance_found_for_loose_address_match"
    | "origin_not_found"
    | "destination_not_found"
    | "no_driving_route"
    | "distance_unavailable";
  /** One decimal; null without a distance. */
  miles: string | null;
}

/** Looking a journey's distance up. Nothing is kept: Google's terms don't allow storing it. */
export interface MileageDistanceOperations {
  /** Google's driving distance between two addresses, one way. Any signed-in caller. */
  mileageDistance(
    ctx: SecurityContext,
    input: { origin: string; destination: string },
  ): Promise<MileageDistanceView>;
  /** Whether this workspace can look driving distances up. Any signed-in caller. */
  drivingDistanceAvailable(ctx: SecurityContext): Promise<boolean>;
}

export function mileageDistanceOperations(
  drivingDistances: DrivingDistances,
): MileageDistanceOperations {
  return {
    async mileageDistance(ctx, input) {
      const from = input.origin.trim();
      const to = input.destination.trim();
      const refused = [...addressRefusals("origin", from), ...addressRefusals("destination", to)];
      if (refused.length > 0) throw invalidInput(refused);
      return viewOf(await drivingDistances.between(ctx, { from, to }));
    },
    drivingDistanceAvailable: (ctx) => drivingDistances.available(ctx),
  };
}

function addressRefusals(field: string, address: string) {
  if (address === "") return [{ field, code: "required" }];
  return address.length > MAX_TEXT_LENGTH ? [{ field, code: "too_long" }] : [];
}

function viewOf(distance: DrivingDistance): MileageDistanceView {
  switch (distance.status) {
    case "found":
      return {
        status: distance.approximate ? "distance_found_for_loose_address_match" : "distance_found",
        miles: milesFromMetres(distance.metres),
      };
    case "address_not_found":
      return {
        status: distance.address === "from" ? "origin_not_found" : "destination_not_found",
        miles: null,
      };
    case "no_route":
      return { status: "no_driving_route", miles: null };
    case "unavailable":
      return { status: "distance_unavailable", miles: null };
  }
}
