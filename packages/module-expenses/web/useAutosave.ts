import {
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import type { ExpensePartsFragment } from "./__generated__/graphql";
import {
  type AutosaveEvent,
  autosaveOf,
  type AutosaveRules,
  autosaveStatus,
  changedFields,
  hasUnsaved,
  keepsOnLeaving,
  nextAutosave,
  shownProblems,
} from "./autosave";
import { caughtFailureText, caughtFieldTexts } from "./failureText";
import { useClosedPageFailure } from "./useClosedPageFailure";

type Options<V> = {
  /** The expense the form is of, for a save that fails once its page is closed. */
  expense: ExpensePartsFragment;
  /** The record's values as last read. */
  stored: V;
  rules: AutosaveRules<V>;
  /** Whether the expense can't be changed now, such as once it is claimed in another tab. */
  locked: boolean;
  /** Saves the whole form and answers with the values as stored. */
  save: (values: V) => Promise<V>;
};

/** Saves a form by itself as `rules` say. Leaving the page sends what can still be saved. */
export function useAutosave<V extends object>({
  expense,
  stored,
  rules,
  locked,
  save,
}: Options<V>) {
  const [state, setState] = useState(() => autosaveOf(stored));
  // An answer can come after the page closed, when no render brings the newest state.
  const latest = useRef(state);
  const reportIfClosed = useClosedPageFailure(expense);

  const dispatch = (event: AutosaveEvent<V>) => {
    const before = latest.current;
    const next = nextAutosave(before, event, rules);
    latest.current = next;
    setState(next);
    if (next.sending !== null && next.sending !== before.sending) send(next.sending);
  };
  const send = (values: V) => {
    save(values).then(
      (saved) => dispatch({ type: "saved", stored: saved }),
      (error: unknown) => {
        dispatch({
          type: "refused",
          reason: caughtFailureText(error),
          fields: caughtFieldTexts(error),
        });
        if (latest.current.sending === null) reportIfClosed(error);
      },
    );
  };

  const takeStored = useEffectEvent(() => dispatch({ type: "refetched", stored }));
  const storedKey = JSON.stringify(stored);
  useEffect(() => takeStored(), [storedKey]);
  const finish = useEffectEvent(() => dispatch({ type: "finished" }));
  useEffect(() => () => finish(), []);

  // Input a claim overtook would look like what was claimed; it is back when the expense is.
  const form = locked ? autosaveOf(state.stored) : state;
  const unsavedFields: readonly PropertyKey[] = changedFields(form.values, form.stored);
  return {
    values: form.values,
    stored: form.stored,
    status: autosaveStatus(form, rules),
    /** Why the last save was refused. */
    reason: form.refused?.reason,
    problems: shownProblems(form, rules),
    unsaved: hasUnsaved(form),
    unsavedFields,
    keepsOnLeaving: keepsOnLeaving(form, rules),
    change: (values: V) => dispatch({ type: "changed", values }),
    retry: () => dispatch({ type: "retried" }),
    undo: () => dispatch({ type: "undone" }),
    /** For the element around the fields: typed input is finished when its field is left or on Enter. */
    fieldEvents: {
      onBlur: ({ target }: FocusEvent) => {
        if (isTypedIn(target)) dispatch({ type: "finished" });
      },
      onKeyDown: ({ key, target, nativeEvent }: KeyboardEvent) => {
        if (key === "Enter" && target instanceof HTMLInputElement && !nativeEvent.isComposing) {
          dispatch({ type: "finished" });
        }
      },
    },
  };
}

function isTypedIn(target: EventTarget): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}
