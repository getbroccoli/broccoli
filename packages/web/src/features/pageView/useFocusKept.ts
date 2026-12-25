import { useLayoutEffect, useRef } from "react";

import { menuTriggerOf } from "./menuTriggerOf";

/**
 * Gives focus back to the control that lost it while `busy` disabled it, unless the person moved on.
 * Call what it returns just before `busy` turns true: disabling a control drops its focus at once.
 */
export function useFocusKept(busy: boolean): () => void {
  const held = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (busy) return;
    const control = held.current;
    held.current = null;
    // Focus lost to a disabled control falls to the page, or to the dialog around it.
    if (control instanceof HTMLElement && document.activeElement?.contains(control)) {
      control.focus();
    }
  }, [busy]);
  return () => {
    const focused = document.activeElement;
    held.current = menuTriggerOf(focused) ?? focused;
  };
}
