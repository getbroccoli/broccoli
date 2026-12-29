import type { ComponentRenderProps } from "@json-render/react";
import { use, useLayoutEffect, useReducer, useRef } from "react";

import { t } from "@/i18n";

import { type FieldSave, type FieldSaves, nextFieldSaves, reasonUnder } from "./fieldSave";
import { PageCall, type PageFieldError, PageFieldWrite } from "./pageCall";

/** A form's fields that save as you go: what each shows of its newest save, and how to save or undo one. */
export type FieldSaveControls = {
  /** The save of `field`: its newest call, or idle when it saved or changed nothing. */
  saveOf: (field: string) => FieldSave;
  /**
   * Saves `field` by the call `emit` starts, changing the page's title as `change` says, if it does; `describe` words
   * an error that names the field; `onSettled` reports whether the save landed.
   */
  start: (
    field: string,
    emit: () => void,
    change: { from: unknown; to: unknown } | undefined,
    describe: (error: PageFieldError) => string,
    onSettled: (saved: boolean) => void,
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
    start: (field, emit, change, describe, onSettled) => {
      const call = (calls.current.get(field) ?? 0) + 1;
      calls.current.set(field, call);
      dispatch({ type: "started", field, call });
      void callFrom(emit, { toast: false, change, field }).then((outcome) => {
        if (!outcome) dispatch({ type: "untracked", field, call });
        else if (outcome.status === "saved") dispatch({ type: "saved", field, call });
        else {
          dispatch({
            type: "refused",
            field,
            call,
            reason: reasonUnder(
              field,
              outcome.alert ? { ...outcome, reason: t("appPages.saveFailed") } : outcome,
              describe,
            ),
          });
        }
        onSettled(outcome?.status === "saved");
      });
    },
    undo: (field) => dispatch({ type: "undone", field }),
  };
}

/** Whether a form's change saves the field itself, rather than calling an action of its module. */
export function savesByField(bindings: ComponentRenderProps["element"]["on"]): boolean {
  const change = bindings?.change;
  return (Array.isArray(change) ? change : [change]).some(
    (binding) => binding?.action === "saveField",
  );
}

/** Supplies the app page's saveField handler with the field for this change event. */
export function useFieldEmitter(
  bindings: ComponentRenderProps["element"]["on"],
  recordType: string,
  recordId: string | null,
  emit: () => void,
) {
  const write = use(PageFieldWrite);
  const savesField = savesByField(bindings);
  return (field: string, value: unknown) => {
    write.current = savesField && recordId ? { recordType, recordId, field, value } : null;
    try {
      emit();
    } finally {
      write.current = null;
    }
  };
}

// Keep the newest queued change for each field. Markdown checks focus and uploads again before saving.
export function useQueuedFieldWrites(
  recordId: string | null,
  clearSavedDraft: (field: string, value: unknown) => void,
) {
  const saving = useRef(new Map<string, { value: unknown }>());
  const queue = useRef(new Map<string, () => void>());
  const leaving = useRef(false);
  useLayoutEffect(() => {
    const [running, queued] = [saving.current, queue.current];
    return () => {
      running.clear();
      queued.clear();
    };
  }, [recordId]);
  const queueSave = (
    field: string,
    value: unknown,
    begin: (settle: (saved: boolean) => void) => void,
    retry: () => void,
  ) => {
    if (saving.current.get(field)?.value === value) {
      queue.current.delete(field);
      return;
    }
    if (saving.current.size > 0 && !leaving.current) {
      queue.current.set(field, retry);
      return;
    }
    const write = { value };
    saving.current.set(field, write);
    begin((saved) => {
      if (saving.current.get(field) !== write) return;
      saving.current.delete(field);
      if (saved) clearSavedDraft(field, value);
      for (const [name, next] of queue.current) {
        if (saving.current.size > 0) break;
        queue.current.delete(name);
        next();
      }
    });
  };
  /** Sends the waiting saves, and those `save` starts, at once: leaving the page drops the queue. */
  const sendNow = (save: () => void) => {
    leaving.current = true;
    queue.current.forEach((retry) => retry());
    queue.current.clear();
    save();
    leaving.current = false;
  };
  return { queueSave, removeSave: (field: string) => queue.current.delete(field), sendNow };
}

const IDLE: FieldSave = { status: "idle" };
const NO_SAVES: FieldSaves = new Map();
