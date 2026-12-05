import type { Mode } from "@/__generated__/graphql";

import type { SetupFlow } from "./setupSteps";

/** A setup flow in a build with a module that has its own setup page. */
export const flow = (mode: Mode, hasOwner: boolean, fresh = false): SetupFlow => ({
  mode,
  hasOwner,
  fresh,
  modulePages: [{ id: "extra", title: "Extra", path: "/setup/time-off" }],
});
