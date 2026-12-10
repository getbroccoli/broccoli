import { createContext } from "react";

/** A field a page action refused, as the action's schema named it. */
export type PageFieldError = { field: string; code: string; message?: string | null };

/** What a page's calls are doing, as a dialog over it reads them. */
export type PageCallState = {
  /** A call runs, and the page reads again before another may start. */
  busy: boolean;
  /** Why the last call was refused, as the page shows it; null when it was not. */
  refusal: string | null;
  /** The fields that refusal named, which a form shows under them. */
  fieldErrors: readonly PageFieldError[];
  /** How many calls succeeded on this page, so a dialog sees each new one. */
  saves: number;
  /** An open dialog shows the refusal in place of the page, from none; the returned function gives it back. */
  takeRefusal: () => () => void;
};

/** No field errors, as one value, so a form sees a refused call that named no field. */
export const NO_FIELD_ERRORS: readonly PageFieldError[] = [];

/** The page's calls; idle by default, as on a page that makes none. */
export const PageCall = createContext<PageCallState>({
  busy: false,
  refusal: null,
  fieldErrors: NO_FIELD_ERRORS,
  saves: 0,
  takeRefusal: () => () => undefined,
});
