import { z } from "zod";
import type { DrivingDistance, DrivingRoute } from "@getbroccoli/sdk/drivingDistances";

import { urlUnder } from "../../utils";
import { DrivingDistanceError, type GoogleKeyRefusal } from "./drivingDistanceError";
import { postLookup } from "./postLookup";

/** Asks Google's Routes API with the workspace's own key. */
export async function lookUpWithGoogle(
  { url, key }: { url: string; key: string },
  { from, to }: DrivingRoute,
): Promise<DrivingDistance> {
  const { ok, status, body } = await postLookup(
    urlUnder(url, "directions/v2:computeRoutes"),
    {
      "x-goog-api-key": key,
      "x-goog-fieldmask": "routes.legs.distanceMeters,geocodingResults",
    },
    {
      origin: { address: from },
      destination: { address: to },
      travelMode: "DRIVE",
      routingPreference: "TRAFFIC_UNAWARE",
      // "Newport" means the British one: mileage rates are HMRC's.
      regionCode: "GB",
    },
  );
  if (ok) {
    const answer = Routes.safeParse(body);
    if (!answer.success) throw new DrivingDistanceError(status);
    return distanceOf(answer.data);
  }
  const details = Refusal.safeParse(body).data?.error.details ?? [];
  const address = refusedAddressOf(details);
  if (address) return { status: "address_not_found", address };
  throw new DrivingDistanceError(status, keyRefusalOf(status, details));
}

const Waypoint = z.object({
  geocoderStatus: z.object({ code: z.number().default(0) }).default({ code: 0 }),
  partialMatch: z.boolean().default(false),
});
const Routes = z.object({
  routes: z
    .array(z.object({ legs: z.array(z.object({ distanceMeters: z.number().default(0) })).min(1) }))
    .default([]),
  geocodingResults: z.object({ origin: Waypoint, destination: Waypoint }),
});
const RefusalDetail = z.object({
  reason: z.string().optional(),
  fieldViolations: z.array(z.object({ field: z.string() })).default([]),
});
const Refusal = z.object({ error: z.object({ details: z.array(RefusalDetail).default([]) }) });

type RefusalDetails = z.infer<typeof RefusalDetail>[];

function distanceOf({ routes, geocodingResults }: z.infer<typeof Routes>): DrivingDistance {
  const { origin, destination } = geocodingResults;
  if (origin.geocoderStatus.code !== 0) return { status: "address_not_found", address: "from" };
  if (destination.geocoderStatus.code !== 0) return { status: "address_not_found", address: "to" };
  const leg = routes[0]?.legs[0];
  if (!leg) return { status: "no_route" };
  return {
    status: "found",
    metres: leg.distanceMeters,
    approximate: origin.partialMatch || destination.partialMatch,
  };
}

/** The address Google names in its refusal; null when the refusal is about something else. */
function refusedAddressOf(details: RefusalDetails): "from" | "to" | null {
  const fields = details.flatMap(({ fieldViolations }) =>
    fieldViolations.map(({ field }) => field),
  );
  if (fields.some((field) => field.startsWith("origin"))) return "from";
  if (fields.some((field) => field.startsWith("destination"))) return "to";
  return null;
}

/** Google's error reasons: https://cloud.google.com/apis/design/errors. */
function keyRefusalOf(status: number, details: RefusalDetails): GoogleKeyRefusal | null {
  const reasons = details.flatMap(({ reason }) => reason ?? []);
  if (reasons.includes("SERVICE_DISABLED")) return "routes_api_off";
  if (reasons.includes("BILLING_DISABLED")) return "billing_off";
  if (reasons.some((reason) => /^API_KEY_.*_BLOCKED$/.test(reason))) return "restricted";
  return [400, 401, 403].includes(status) ? "rejected" : null;
}
