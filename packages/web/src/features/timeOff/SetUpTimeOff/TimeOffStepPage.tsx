import { useSearch } from "@broccoli/web-sdk/router";
import type { ReactNode } from "react";

import { TimeOffStep } from "./TimeOffStep";

/** Setup's time off page, at `/setup/time-off`. */
export function TimeOffStepPage(): ReactNode {
  return <TimeOffStep search={useSearch({ from: "/setup/time-off" })} />;
}
