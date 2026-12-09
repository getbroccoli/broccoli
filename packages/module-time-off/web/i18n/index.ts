import { moduleT } from "@getbroccoli/web-sdk/i18n";

import { timeOffEn } from "./en";

/** Time off's `t`: the shared copy and its own. */
export const t = moduleT(timeOffEn);

/** A key of the shared copy or time off's own. */
export type MessageKey = Parameters<typeof t>[0];
