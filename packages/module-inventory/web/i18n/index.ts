import { moduleT } from "@getbroccoli/web-sdk/i18n";

import { agentEn, bulkEn, labelsEn, removalEn, settingsEn, setupEn } from "./en";

/** Inventory's `t`: the shared copy and its own. */
export const t = moduleT({
  ...agentEn,
  ...bulkEn,
  ...labelsEn,
  ...removalEn,
  ...settingsEn,
  ...setupEn,
});
