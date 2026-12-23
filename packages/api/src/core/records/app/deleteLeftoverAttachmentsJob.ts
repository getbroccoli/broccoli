import type { Logger } from "@getbroccoli/sdk";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";

import type { RecordAttachmentService } from "./recordAttachmentService";

/** Every night at 03:30 London time: deletes the attachments of records that no longer exist. */
export function deleteLeftoverAttachmentsJob({
  attachments,
  logger,
}: {
  attachments: Pick<RecordAttachmentService, "deleteLeftovers">;
  logger: Logger;
}): JobHandlers {
  return {
    "records.deleteLeftoverAttachments": {
      schedule: { cron: "30 3 * * *", timeZone: "Europe/London", payload: {} },
      run: () => attachments.deleteLeftovers(),
      onFailed: () => {
        logger.error("Leftover attachments not deleted: the nightly run failed every attempt");
        return Promise.resolve();
      },
    },
  };
}
