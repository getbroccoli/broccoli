import { createContext } from "react";

/** What a page's calls are doing, as a dialog over it reads them. */
export type PageCallState = {
  /** A call runs, and the page reads again before another may start. */
  busy: boolean;
  /** Why the last call was refused, as the page shows it; null when it was not. */
  refusal: string | null;
  /** How many calls succeeded on this page, so a dialog sees each new one. */
  saves: number;
  /** An open dialog shows the refusal in place of the page, from none; the returned function gives it back. */
  takeRefusal: () => () => void;
};

/** The page's calls; idle by default, as on a page that makes none. */
export const PageCall = createContext<PageCallState>({
  busy: false,
  refusal: null,
  saves: 0,
  takeRefusal: () => () => undefined,
});
