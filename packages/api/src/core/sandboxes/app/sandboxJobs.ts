import type { Logger } from "@getbroccoli/sdk";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { SandboxService } from "./sandboxService";

/** The sandbox jobs, run as the system. */
export function sandboxJobs({
  sandboxes,
  logger,
}: {
  sandboxes: SandboxService;
  logger: Logger;
}): JobHandlers {
  return {
    "sandboxes.prepareRun": {
      // Prepare applies every migration and writes the demo company, and a live copy can run as
      // long as the 15-minute backup tool: pg-boss must not retry it and drop the database.
      expireInSeconds: 1_200,
      run: ({ runId }) => sandboxes.prepareRun(PrincipalSecurityContext.system(), runId),
      onFailed: ({ runId }) => {
        logger.error({ runId }, "Sandbox run not prepared: every attempt failed");
        return Promise.resolve();
      },
    },
    "sandboxes.stopIdleRuns": {
      schedule: { cron: "*/5 * * * *", timeZone: "Europe/London", payload: {} },
      run: () => sandboxes.stopIdleRuns(PrincipalSecurityContext.system()),
      onFailed: () => {
        logger.error("Idle sandbox runs not stopped: every attempt failed");
        return Promise.resolve();
      },
    },
    "sandboxes.deleteUnusedAgentSandboxes": {
      schedule: { cron: "0 4 * * *", timeZone: "Europe/London", payload: {} },
      run: () => sandboxes.deleteUnusedAgentSandboxes(PrincipalSecurityContext.system()),
      onFailed: () => {
        logger.error("Unused agent sandboxes not deleted: every attempt failed");
        return Promise.resolve();
      },
    },
    "sandboxes.endLogin": {
      run: ({ sandboxId }) => sandboxes.endLogin(PrincipalSecurityContext.system(), sandboxId),
      onFailed: ({ sandboxId }) => {
        logger.error({ sandboxId }, "Sandbox login not ended: every attempt failed");
        return Promise.resolve();
      },
    },
    "sandboxes.followLive": {
      // Every minute: a preview never stays on an old live baseline for long.
      schedule: { cron: "* * * * *", timeZone: "UTC", payload: {} },
      run: () => sandboxes.followLive(PrincipalSecurityContext.system()),
      onFailed: () => {
        logger.error("Previews not moved to live's build: every attempt failed");
        return Promise.resolve();
      },
    },
    "sandboxes.checkSizes": {
      // Every minute: a database above its limit ends its run soon after.
      schedule: { cron: "* * * * *", timeZone: "UTC", payload: {} },
      run: () => sandboxes.checkSizes(PrincipalSecurityContext.system()),
      onFailed: () => {
        logger.error("Sandbox sizes not checked: every attempt failed");
        return Promise.resolve();
      },
    },
  };
}
