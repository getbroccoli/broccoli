import { X } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** What it removes, for screen readers. */
  name: string;
  onRemove: () => void;
};

export function RemoveButton({ name, onRemove }: Props) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="in-[fieldset:disabled]:hidden"
      aria-label={`${t("processBuilder.remove")}: ${name}`}
      onClick={onRemove}
    >
      <X aria-hidden />
    </Button>
  );
}
