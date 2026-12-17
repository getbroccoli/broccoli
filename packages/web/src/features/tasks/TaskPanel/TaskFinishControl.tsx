import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  pending: boolean;
  onMarkDone: () => void;
};

/** Finishes a task without a form: its page for a process's page task, else Mark done. */
export function TaskFinishControl({ pending, onMarkDone }: Props) {
  return (
    <Button size="sm" disabled={pending} onClick={onMarkDone}>
      {t("tasks.markDone")}
    </Button>
  );
}
