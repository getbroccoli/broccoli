import { useEffect, useRef } from "react";

type Step = { saving: boolean; failed: boolean; linkShown: boolean };

/**
 * Keeps focus in the Add person dialog, as the form locked while saving drops it: on the refused
 * field, which may be scrolled out of sight, else on the button to try again, or on the link step.
 */
export function useAddPersonFocus({ saving, failed, linkShown }: Step) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || saving) return;
    if (linkShown) dialog.focus();
    else if (failed) {
      const refused = dialog.querySelector<HTMLElement>("[aria-invalid=true]");
      (refused ?? dialog.querySelector<HTMLElement>("[type=submit]"))?.focus();
    }
  }, [saving, failed, linkShown]);
  return dialogRef;
}
