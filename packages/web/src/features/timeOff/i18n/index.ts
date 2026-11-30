import { moduleT } from "@/i18n";

import { timeOffEn } from "./en";

/** Time off's `t`: the app's copy and its own. */
export const t = moduleT(timeOffEn);

/** A key of the app's copy or time off's own. */
export type MessageKey = Parameters<typeof t>[0];
