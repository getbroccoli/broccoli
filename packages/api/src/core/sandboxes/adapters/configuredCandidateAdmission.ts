import { ApplicationError } from "@broccoli/sdk";

import type { Deployment } from "../../env";
import type { CandidateAdmission } from "../ports";

/**
 * Admits candidates only to a slot whose runs each get a site of their own, which only startup
 * configuration gives: the self-hosted agent slot with its run URL set.
 */
export function configuredCandidateAdmission(deployment: Deployment): CandidateAdmission {
  return {
    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    requireAdmitted: async (slot) => {
      if (deployment.mode === "managed") {
        throw new ApplicationError(
          "UNAVAILABLE",
          "Candidate packages aren't available on managed instances yet.",
        );
      }
      if (slot === "PEOPLE") {
        throw new ApplicationError(
          "UNAVAILABLE",
          "The people slot doesn't run candidate packages yet.",
        );
      }
      if (deployment.mode !== "self_hosted" || deployment.agentSandboxRunUrl === undefined) {
        throw new ApplicationError(
          "UNAVAILABLE",
          "Candidate packages need the agent slot's own run sites. Set SELF_HOSTED_AGENT_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example.",
        );
      }
    },
  };
}
