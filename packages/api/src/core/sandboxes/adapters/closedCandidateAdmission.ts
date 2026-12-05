import { ApplicationError } from "@broccoli/sdk";

import type { CandidateAdmission } from "../ports";

/** Admits no candidate code in any slot, until slots can isolate it; demo builds never ask. */
export const closedCandidateAdmission: CandidateAdmission = {
  requireAdmitted: () =>
    Promise.reject(
      new ApplicationError("UNAVAILABLE", "Sandboxes can't run uploaded modules yet."),
    ),
};
