import type { Logger } from "@getbroccoli/sdk";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { ManualProcessService } from "./manualProcessService";

/**
 * Every day at 06:30 London time, as the system: cancels the stored manual process runs whose
 * latest visit is over a day old, which their people left, even across restarts.
 */
export function cancelIdleRunsJob({
  manualProcesses,
  logger,
}: {
  manualProcesses: ManualProcessService;
  logger: Logger;
}): JobHandlers {
  return {
    "processes.cancelIdleManualRuns": {
      schedule: { cron: "30 6 * * *", timeZone: "Europe/London", payload: {} },
      run: async () => {
        await manualProcesses.cancelIdleRuns(PrincipalSecurityContext.system());
      },
      onFailed: () => {
        logger.error("Idle manual process runs not cancelled: the daily run failed every attempt");
        return Promise.resolve();
      },
    },
  };
}
