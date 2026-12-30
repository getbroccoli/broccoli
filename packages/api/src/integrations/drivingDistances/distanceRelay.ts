import { z } from "zod";
import type { DrivingDistance, DrivingRoute } from "@getbroccoli/sdk/drivingDistances";

import { urlUnder } from "../../utils";
import { BROCCOLI_CLIENT_HEADERS } from "../ai";
import { DrivingDistanceError } from "./drivingDistanceError";
import { postLookup } from "./postLookup";

const RelayAnswer = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("found"),
    metres: z.number().nonnegative(),
    approximate: z.boolean(),
  }),
  z.object({ status: z.literal("address_not_found"), address: z.enum(["from", "to"]) }),
  z.object({ status: z.literal("no_route") }),
]);

/** Asks Broccoli's relay, which looks the distance up at Google with Broccoli's key. */
export async function lookUpThroughRelay(
  { url, credential }: { url: string; credential: string },
  { from, to }: DrivingRoute,
): Promise<DrivingDistance> {
  const { status, body } = await postLookup(
    urlUnder(url, "v1/lookup"),
    { ...BROCCOLI_CLIENT_HEADERS, authorization: `Bearer ${credential}` },
    { from, to },
  );
  const answer = RelayAnswer.safeParse(body);
  if (!answer.success) throw new DrivingDistanceError(status);
  return answer.data;
}
