import { use, useReducer, useRef } from "react";

import { type FieldSave, nextFieldSave, reasonUnder } from "./fieldSave";
import { PageCall, type PageFieldError } from "./pageCall";

/** A field that saves as you go: what it shows of its newest save, and how to save or undo. */
export type FieldSaves = {
  save: FieldSave;
  /**
   * Saves the field by the call `emit` starts, changing the page's title as `change` says, if it does; `describe` words
   * an error that names the field; `onSettled` reports whether the save landed.
   */
  start: (
    emit: () => void,
    change: { from: unknown; to: unknown } | undefined,
    describe: (error: PageFieldError) => string,
    onSettled: (saved: boolean) => void,
  ) => void;
  /** Takes a refusal away; the caller puts the field's value back. */
  undo: () => void;
};

/** The saves of the field `name`, each its own call. */
export function useFieldSave(name: string): FieldSaves {
  const { callFrom } = use(PageCall);
  const [save, dispatch] = useReducer(nextFieldSave, IDLE);
  // Numbers this field's calls, so only the newest one's outcome shows.
  const calls = useRef(0);
  return {
    save,
    start: (emit, change, describe, onSettled) => {
      const call = ++calls.current;
      dispatch({ type: "started", call });
      void callFrom(emit, { toast: false, change }).then((outcome) => {
        if (!outcome) dispatch({ type: "untracked", call });
        else if (outcome.status === "saved") dispatch({ type: "saved", call });
        else dispatch({ type: "refused", call, reason: reasonUnder(name, outcome, describe) });
        onSettled(outcome?.status === "saved");
      });
    },
    undo: () => dispatch({ type: "undone" }),
  };
}

const IDLE: FieldSave = { status: "idle" };
