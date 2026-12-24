import { useBlocker } from "@tanstack/react-router";
import type { RefObject } from "react";

type Props = {
  form: RefObject<HTMLElement | null>;
  unsaved: boolean;
};

/**
 * Saves the field being typed in when the page is left without moving focus, as Back does: a form
 * that saves as you go saves a field on blur. The browser asks on reload, which would drop the save.
 */
export function SaveOnLeave({ form, unsaved }: Props) {
  useBlocker({
    shouldBlockFn: () => {
      const field = document.activeElement;
      if (field instanceof HTMLElement && form.current?.contains(field)) field.blur();
      return false;
    },
    enableBeforeUnload: () => unsaved,
  });
  return null;
}
