import type { ComponentType } from "react";

import { extensionPoint } from "@/lib/modules";

export interface TodayCardProps {
  /** The signed-in person's employee; null for an account without one. */
  viewerId: string | null;
  /** The company's date today. */
  today: string;
}

/** Modules' cards on Today, in the main column and beside it; each reads its own data. */
export const todayCards = extensionPoint<{
  Main?: ComponentType<TodayCardProps>;
  Side?: ComponentType<TodayCardProps>;
}>("Today");
