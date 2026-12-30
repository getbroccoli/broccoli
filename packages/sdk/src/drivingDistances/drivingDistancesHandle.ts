import type { SecurityContext } from "../security";

/** Two addresses as a person typed them. */
export interface DrivingRoute {
  from: string;
  to: string;
}

/** What Google Maps answers about the drive between two addresses. */
export type DrivingDistance =
  /** `approximate` when Google matched an address only in part, so the route may be wrong. */
  | { status: "found"; metres: number; approximate: boolean }
  | { status: "address_not_found"; address: "from" | "to" }
  | { status: "no_route" }
  /** No key, a limit reached, or no answer. */
  | { status: "unavailable" };

/**
 * Google Maps driving distances. Google's terms don't allow keeping an answer: show it, and never
 * store or cache it. Any signed-in caller may ask; ask outside a transaction.
 */
export interface DrivingDistances {
  /** Whether this workspace can look distances up now. */
  available(ctx: SecurityContext): Promise<boolean>;
  /** Answers `unavailable` instead of throwing when Google fails. */
  between(ctx: SecurityContext, route: DrivingRoute): Promise<DrivingDistance>;
}
