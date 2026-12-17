import { BulkBar, Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

// The Tasks API accepts at most this many decisions in one request.
export const MAX_TASKS_PER_APPROVAL = 50;

type Props = {
  count: number;
  approving: boolean;
  onApprove: () => void;
  onClear: () => void;
};

/** The selected-rows bar on Tasks, offering Approve for the picked approval tasks. */
export function TaskBulkApproveBar({ count, approving, onApprove, onClear }: Props) {
  const tooMany = count > MAX_TASKS_PER_APPROVAL;
  return (
    <BulkBar
      count={count}
      actions={
        <>
          <Button size="sm" disabled={approving || count === 0 || tooMany} onClick={onApprove}>
            {t("tasks.bulk.approve")}
          </Button>
          {tooMany && (
            <span className="text-xs text-muted-foreground" role="status">
              {t("tasks.bulk.tooMany", { count: String(MAX_TASKS_PER_APPROVAL) })}
            </span>
          )}
        </>
      }
      onClear={onClear}
    />
  );
}
