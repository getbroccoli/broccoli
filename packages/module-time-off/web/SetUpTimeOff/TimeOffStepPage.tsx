import { useSearch } from "@getbroccoli/web-sdk/router";

import { TimeOffStep } from "./TimeOffStep";

/** Setup's time off page, at `/setup/time-off`. */
export function TimeOffStepPage() {
  return <TimeOffStep search={useSearch({ from: "/setup/time-off" })} />;
}
