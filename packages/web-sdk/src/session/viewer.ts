import { createContext, use } from "react";

/** The signed-in user reading the page, as the app's session gives it. */
export interface Viewer {
  /** Their user id. */
  id: string;
  /** Their own employee record, or the one they act as; null for a user without one. */
  employee?: { id: string } | null;
  /** What they may do, so a screen shows only what they can use. */
  operations: readonly string[];
  /** Profile keys the session already returns, such as `expenses.FINANCE`. */
  permissionProfiles?: readonly string[];
}

/** Provides the signed-in user to the pages the app shows them. */
export const ViewerProvider = createContext<Viewer | null>(null);

/** The signed-in user reading the page. */
export function useViewer(): Viewer {
  const viewer = use(ViewerProvider);
  if (!viewer) throw new Error("A page for a signed-in user renders inside the app's session");
  return viewer;
}

/** The signed-in user, or null where none is known yet, such as a screen before an account exists. */
export function useOptionalViewer(): Viewer | null {
  return use(ViewerProvider);
}
