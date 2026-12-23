import type { Logger } from "@getbroccoli/sdk";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { LeftoverAttachmentService } from "./leftoverAttachmentService";

/** Every night at 03:30 London time, as the system: deletes the attachments of records that no longer exist. */
export function deleteLeftoverAttachmentsJob({
  leftovers,
  logger,
}: {
  leftovers: LeftoverAttachmentService;
  logger: Logger;
}): JobHandlers {
  return {
    "records.deleteLeftoverAttachments": {
      schedule: { cron: "30 3 * * *", timeZone: "Europe/London", payload: {} },
      expireInSeconds: 60 * 60,
      run: () => leftovers.deleteLeftovers(PrincipalSecurityContext.system()),
      onFailed: () => {
        logger.error("Leftover attachments not deleted: the nightly run failed every attempt");
        return Promise.resolve();
      },
    },
  };
}
