import { z } from "zod";
import type { ProcessActionRegistrations } from "@broccoli/sdk/processes";
import type { Records } from "@broccoli/sdk/records";

import { serviceRequestRepository } from "../db";

/** Service requests' record type. */
const SERVICE_REQUEST_RECORD = "acme.fleet.ServiceRequest";

/** Most characters of a requester's name, email and details, as the public form's inputs allow. */
const MAX_NAME_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const MAX_DETAILS_LENGTH = 4000;

/**
 * The action the public service request form runs: it stores the request, names its author, a
 * public visitor or anyone else, in the request's history, and returns the request's id. Anyone
 * may send one, so it checks no grant.
 */
export function serviceRequestActions(records: Records): ProcessActionRegistrations {
  return {
    "acme.fleet.createRequest": {
      params: z.strictObject({
        name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
        email: z.email().max(MAX_EMAIL_LENGTH),
        details: z.string().trim().min(1).max(MAX_DETAILS_LENGTH),
      }),
      creates: SERVICE_REQUEST_RECORD,
      run: async (_, tx, { params, author, cause }) => {
        const request = await serviceRequestRepository(tx).insertRequest(params);
        await records.trusted(tx).appendHistory(author, {
          recordType: SERVICE_REQUEST_RECORD,
          operation: "CREATED",
          cause,
          records: [
            {
              recordId: request.id,
              changes: (["name", "email", "details"] as const).map((field) => ({
                field,
                oldValue: null,
                newValue: request[field],
              })),
            },
          ],
        });
        return { createdRecord: { recordType: SERVICE_REQUEST_RECORD, recordId: request.id } };
      },
    },
  };
}
