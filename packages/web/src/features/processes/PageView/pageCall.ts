import { createContext } from "react";

/** A field a RecordForm's `change` saves through `saveField`, as the form's `recordType` and value name it. */
export type FieldWrite = {
  recordType: string;
  recordId: string;
  field: string;
  value: unknown;
};

/** The field a form is saving right now: set only while its `change` event runs, so the app page's `saveField` handler reads it. */
export const PageFieldWrite = createContext<{ current: FieldWrite | null }>({ current: null });

/** A field a page action refused, as the action's schema named it. */
export type PageFieldError = { field: string; code: string; message?: string | null };

/** How a call a part tracked ended: saved, or refused with why, as the page would say it, and the fields it named. */
export type TrackedCallOutcome =
  | { status: "saved" }
  | { status: "refused"; reason: string; fieldErrors: readonly PageFieldError[] };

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
  /**
   * Runs `emit` and follows the `call` it starts without disabling the page or filling its alert;
   * null when `emit` started no call, or the viewer left before it ended. A refusal resolves, never rejects.
   */
  callFrom: (emit: () => void, options: CallOptions) => Promise<TrackedCallOutcome | null>;
  /** Runs a normal page call and follows its success without changing its busy or refusal state. */
  emitWithSuccess: (emit: () => void, onSaved: () => void) => void;
};

/** How a tracked call ends: whether it toasts, and the page title it changes, if one. */
export type CallOptions = {
  toast: boolean;
  /** A page whose address reads the old title `from` follows it to `to`. */
  change?: { from: unknown; to: unknown };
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
  emitWithSuccess: (emit) => emit(),
  callFrom: (emit) => {
    emit();
    return Promise.resolve(null);
  },
});
