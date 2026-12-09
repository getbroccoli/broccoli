// What this module adds to core's shared registries.
import type { AddedPeople } from "./importApprovalService";
import type { MapFileJob } from "./fileSourceService";
import type { ReadOriginalFileJob } from "./originalFileReadService";

declare module "@getbroccoli/sdk/records" {
  interface CauseKinds {
    /** People approved in the import, from a file or Slack, became employees. */
    ADDED_FROM_IMPORT: true;
    /** The setup owner became an employee when a fresh company finished setup. */
    ADDED_AS_OWNER_AT_SETUP: true;
  }
}

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** The people the owner approved became employees. */
    "imports.people_added": AddedPeople;
    /** The owner let the external agent read a file in full; it waits for the agent now. */
    "imports.original_file_read_allowed": { sourceId: string };
  }
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "imports.mapFile": MapFileJob;
    "imports.readOriginalFile": ReadOriginalFileJob;
  }
}
