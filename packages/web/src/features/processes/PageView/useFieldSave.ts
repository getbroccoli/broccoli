import { use, useReducer, useRef } from "react";

import { type FieldSave, type FieldSaves, nextFieldSaves, reasonUnder } from "./fieldSave";
import { PageCall, type PageFieldError } from "./pageCall";

/** A form's fields that save as you go: what each shows of its newest save, and how to save or undo one. */
export type FieldSaveControls = {
  /** The save of `field`: its newest call, or idle when it saved or changed nothing. */
  saveOf: (field: string) => FieldSave;
  /** True while any of the form's fields saves; the form saves one change at a time. */
  saving: boolean;
  /**
   * Saves `field` by the call `emit` starts, changing the page's title as `change` says, if it does; `describe` words
   * an error that names the field; `onSaved` runs once the save landed.
   */
  start: (
    field: string,
    emit: () => void,
    change: { from: unknown; to: unknown } | undefined,
    describe: (error: PageFieldError) => string,
    onSaved: () => void,
  ) => void;
  /** Takes `field`'s refusal away; the caller puts the field's value back. */
  undo: (field: string) => void;
};

/** The saves of a form's fields as you go, each call its own, so a refusal belongs to the field it names. */
export function useFieldSave(): FieldSaveControls {
  const { callFrom } = use(PageCall);
  const [saves, dispatch] = useReducer(nextFieldSaves, NO_SAVES);
  // Numbers each field's calls, so only its newest one's outcome shows.
  const calls = useRef(new Map<string, number>());
  return {
    saveOf: (field) => saves.get(field) ?? IDLE,
    saving: [...saves.values()].some(({ status }) => status === "saving"),
    start: (field, emit, change, describe, onSaved) => {
      const call = (calls.current.get(field) ?? 0) + 1;
      calls.current.set(field, call);
      dispatch({ type: "started", field, call });
      void callFrom(emit, { toast: false, change }).then((outcome) => {
        if (!outcome) dispatch({ type: "untracked", field, call });
        else if (outcome.status === "saved") {
          dispatch({ type: "saved", field, call });
          onSaved();
        } else {
          dispatch({
            type: "refused",
            field,
            call,
            reason: reasonUnder(field, outcome, describe),
          });
        }
      });
    },
    undo: (field) => dispatch({ type: "undone", field }),
  };
}

const IDLE: FieldSave = { status: "idle" };
const NO_SAVES: FieldSaves = new Map();
