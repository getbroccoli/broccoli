import type { Mode } from "@/__generated__/graphql";

import type { SetupFlow } from "./setupSteps";

/** A setup flow, with or without a module's own setup page. */
export const flow = (
  mode: Mode,
  hasOwner: boolean,
  fresh = false,
  demo = false,
  withModulePage = true,
): SetupFlow => ({
  mode,
  hasOwner,
  fresh,
  demo,
  modulePages: withModulePage ? [{ id: "extra", title: "Extra", path: "/setup/time-off" }] : [],
});
