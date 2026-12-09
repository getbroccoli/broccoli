import { X } from "@phosphor-icons/react";
import { Button, SheetClose } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** The panel's close icon in its header. */
export function PanelCloseButton() {
  return (
    <SheetClose render={<Button variant="ghost" size="icon" aria-label={t("sandboxes.close")} />}>
      <X />
    </SheetClose>
  );
}
