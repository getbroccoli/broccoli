import { Outlet } from "@broccoli/web-sdk/router";
import type { ReactNode } from "react";

import { TimeOffSettings } from "./TimeOffSettings";

/** Settings' Time off page; one time off type opens over the list. */
export function TimeOffSettingsPage(): ReactNode {
  return (
    <>
      <TimeOffSettings />
      <Outlet />
    </>
  );
}
