import { moduleT } from "@getbroccoli/web-sdk/i18n";

import { labelsEn, removalEn, settingsEn } from "./en";

/** Inventory's `t`: the shared copy and its own. */
export const t = moduleT({ ...labelsEn, ...removalEn, ...settingsEn });
