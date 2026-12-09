import { Outlet } from "@getbroccoli/web-sdk/router";

import { TimeOffSettings } from "./TimeOffSettings";

/** Settings' Time off page; one time off type opens over the list. */
export function TimeOffSettingsPage() {
  return (
    <>
      <TimeOffSettings />
      <Outlet />
    </>
  );
}
