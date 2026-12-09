import { ApplicationError } from "@getbroccoli/sdk";

import type { Deployment } from "../../env";
import { slotLabel } from "../domain";
import type { CandidateAdmission } from "../ports";

/**
 * Admits candidates on managed instances, whose live origin the builds check at start, and on a
 * self-hosted slot with its run URL set, whose runs each get a site of their own.
 */
export function configuredCandidateAdmission(deployment: Deployment): CandidateAdmission {
  return {
    packageUploads: deployment.mode !== "sandbox",
    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    requireAdmitted: async (slot) => {
      if (deployment.mode === "managed") return;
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
