import { ApplicationError } from "@broccoli/sdk";

import { allowsCandidateUploads, type Deployment } from "../../env";
import { slotLabel } from "../domain";
import type { CandidateAdmission } from "../ports";

/**
 * Admits candidates only to a slot whose runs each get a site of their own, which only startup
 * configuration gives: a self-hosted slot with its run URL set.
 */
export function configuredCandidateAdmission(deployment: Deployment): CandidateAdmission {
  return {
    packageUploads: allowsCandidateUploads(deployment.mode),
    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    requireAdmitted: async (slot) => {
      if (deployment.mode === "managed") {
        throw new ApplicationError(
          "UNAVAILABLE",
          "Candidate packages aren't available on managed instances yet.",
        );
      }
      const runUrl =
        deployment.mode === "self_hosted"
          ? {
              AGENT: deployment.agentSandboxRunUrl,
              PEOPLE: deployment.peopleSandboxRunUrl,
              SECOND_PEOPLE: undefined,
            }[slot]
          : undefined;
      if (runUrl === undefined) {
        const variable = `SELF_HOSTED_${slot}_SANDBOX_RUN_URL`;
        throw new ApplicationError(
          "UNAVAILABLE",
          `Candidate packages need the ${slotLabel(slot)} slot's own run sites. Set ${variable} to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example.`,
        );
      }
    },
  };
}
