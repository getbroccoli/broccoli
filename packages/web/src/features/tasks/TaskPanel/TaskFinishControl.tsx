import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** Outlined beside a task's main button. */
  variant?: "default" | "outline";
  pending: boolean;
  onMarkDone: () => void;
};

/** Marks a task without a form done. */
export function TaskFinishControl({ variant, pending, onMarkDone }: Props) {
  return (
    <Button size="sm" variant={variant} disabled={pending} onClick={onMarkDone}>
      {t("tasks.markDone")}
    </Button>
  );
}
