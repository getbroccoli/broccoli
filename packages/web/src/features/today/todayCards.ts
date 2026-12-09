import type { TodayCardsPart } from "@getbroccoli/web-sdk/today";

import { extensionPoint } from "@/lib/modules";

/** Modules' cards on Today, in the main column and beside it; each reads its own data. */
export const todayCards = extensionPoint<TodayCardsPart>("Today");
