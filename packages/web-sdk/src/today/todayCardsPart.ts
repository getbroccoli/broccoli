import type { ComponentType } from "react";

/** A module's cards on Today, in the main column and beside it; each reads its own data. */
export interface TodayCardsPart {
  Main?: ComponentType<TodayCardProps>;
  Side?: ComponentType<TodayCardProps>;
}

export interface TodayCardProps {
  /** The signed-in person's employee; null for an account without one. */
  viewerId: string | null;
  /** The company's date today. */
  today: string;
}
