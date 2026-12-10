import { use, useEffect, useReducer, useRef } from "react";

import { type FieldSave, nextFieldSave, reasonUnder, SAVED_FOR_MS } from "./fieldSave";
import { PageCall, type PageFieldError } from "./pageCall";

/** A field that saves as you go: what it shows of its newest save, and how to save or undo. */
export type FieldSaves = {
  save: FieldSave;
  /** Saves the field by the call `emit` starts; `describe` words an error that names the field; `onSaved` runs once the save landed. */
  start: (
    emit: () => void,
    describe: (error: PageFieldError) => string,
    onSaved: () => void,
  ) => void;
  /** Takes a refusal away; the caller puts the field's value back. */
  undo: () => void;
};

/** The saves of the field `name`, each its own call; "Saved" fades after a while. */
export function useFieldSave(name: string): FieldSaves {
  const { callFrom } = use(PageCall);
  const [save, dispatch] = useReducer(nextFieldSave, IDLE);
  // Numbers this field's calls, so only the newest one's outcome shows.
  const calls = useRef(0);
  useEffect(() => {
    if (save.status !== "saved") return;
    const fade = setTimeout(() => dispatch({ type: "faded", call: save.call }), SAVED_FOR_MS);
    return () => clearTimeout(fade);
  }, [save]);
  return {
    save,
    start: (emit, describe, onSaved) => {
      const call = ++calls.current;
      dispatch({ type: "started", call });
      void callFrom(emit, { toast: false }).then((outcome) => {
        if (!outcome) dispatch({ type: "untracked", call });
        else if (outcome.status === "saved") {
          dispatch({ type: "saved", call });
          onSaved();
        } else dispatch({ type: "refused", call, reason: reasonUnder(name, outcome, describe) });
      });
    },
    undo: () => dispatch({ type: "undone" }),
  };
}

const IDLE: FieldSave = { status: "idle" };
