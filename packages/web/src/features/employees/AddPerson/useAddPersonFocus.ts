import { useEffect, useRef } from "react";

type Step = { saving: boolean; failed: boolean };

/**
 * Puts focus back in the Add person form when adding fails, as the form locked while saving drops
 * it: on the refused field, which may be scrolled out of sight, else on the button to try again.
 */
export function useAddPersonFocus({ saving, failed }: Step) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || saving || !failed) return;
    const refused = dialog.querySelector<HTMLElement>("[aria-invalid=true]");
    (refused ?? dialog.querySelector<HTMLElement>("[type=submit]"))?.focus();
  }, [saving, failed]);
  return dialogRef;
}
