import { createContext } from "react";

/** What a page's calls are doing, as a dialog over it reads them. */
export type PageCallState = {
  /** A call is on its way. */
  busy: boolean;
  /** Why the last call was refused, as the page shows it; null when it was not. */
  refusal: string | null;
  /** How many calls succeeded on this page, so a dialog sees each new one. */
  saves: number;
  /** Forgets the last refusal. */
  clearRefusal: () => void;
};

/** The page's calls; idle by default, as on a page that makes none. */
export const PageCall = createContext<PageCallState>({
  busy: false,
  refusal: null,
  saves: 0,
  clearRefusal: () => undefined,
});
