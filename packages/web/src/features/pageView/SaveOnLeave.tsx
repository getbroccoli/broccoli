import { useBlocker } from "@tanstack/react-router";
import { type RefObject, use } from "react";

import { PageTitle } from "./pageTitle";
import type { typedText } from "./typedText";

type Props = {
  form: RefObject<HTMLElement | null>;
  typed: ReturnType<typeof typedText>;
  /** Runs a function whose saves go out at once instead of one after another. */
  sendNow: (save: () => void) => void;
};

/**
 * Saves the field being typed in when the page is left without moving focus, as Back does: a form
 * that saves as you go saves a field on blur. A reload may drop that save, so the browser asks first.
 */
export function SaveOnLeave({ form, typed, sendNow }: Props) {
  // The heading holds the form's title field, outside the form itself.
  const heading = use(PageTitle)?.host;
  const saveAll = () => {
    // A blur leaves Markdown unsaved while an image uploads.
    typed.saveAllTyped();
    const field = document.activeElement;
    if (!(field instanceof HTMLElement)) return;
    if (form.current?.contains(field) || heading?.contains(field)) field.blur();
  };
  useBlocker({
    shouldBlockFn: () => {
      sendNow(saveAll);
      return false;
    },
    enableBeforeUnload: () => {
      sendNow(saveAll);
      return typed.unsaved();
    },
  });
  return null;
}
