import { z } from "zod";
import type { TriggeringEventRegistration } from "@getbroccoli/sdk/processes";

import { PARKING_SPACE_TYPE } from "./parkingRecordType";

/** Connects a space's new holder to the space, so the process runs about it. */
export const spaceAssigned: TriggeringEventRegistration = {
  recordType: PARKING_SPACE_TYPE,
  recordIds: (payload) => [z.object({ spaceId: z.string() }).parse(payload).spaceId],
  payloadFor: (payload) => payload,
};
