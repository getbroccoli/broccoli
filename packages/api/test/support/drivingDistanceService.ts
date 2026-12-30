import type { Orm } from "@getbroccoli/sdk/db";

import type { Mode } from "../../src/core/env";
import { createDrivingDistanceService, type DrivingDistanceService } from "../../src/core/instance";
import { createLogger } from "../../src/core/logger";
import { testDeployment } from "./testDeployment";
import { TEST_SECRET_BOX } from "./testSecretBox";

/** Driving distances from a fake Google at this URL, which also serves the relay. */
export function drivingDistances(
  orm: Orm,
  { mode = "self_hosted", url }: { mode?: Mode; url: string },
): DrivingDistanceService {
  const deployment = testDeployment(mode);
  return createDrivingDistanceService({
    orm,
    secretBox: TEST_SECRET_BOX,
    deployment:
      deployment.mode === "managed"
        ? { ...deployment, distanceRelayUrl: `${url}/distance` }
        : deployment,
    logger: createLogger("silent"),
    googleRoutesUrl: url,
  });
}
