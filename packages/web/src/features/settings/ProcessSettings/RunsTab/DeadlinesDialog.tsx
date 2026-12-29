import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";
import { toast } from "sonner";

import {
  ChangeProcessRunDeadlinesDocument,
  ProcessRunDeadlineChangesDocument,
} from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { t } from "@/i18n";

type Props = {
  runId: string;
  onClose: () => void;
};

/** Which open tasks would move to the record's dates now, to confirm. */
export function DeadlinesDialog({ runId, onClose }: Props) {
  const { data, error } = useQuery(ProcessRunDeadlineChangesDocument, {
    variables: { runId },
    // Worked out from the record's dates now; an older answer must not be confirmed.
    fetchPolicy: "no-cache",
  });
  const [change, changing] = usePayloadMutation(ChangeProcessRunDeadlinesDocument);
  const changes = data?.processRunDeadlineChanges;
  const confirm = async () => {
    const input = { runId, changes: changes!.map(({ taskId, to }) => ({ taskId, to })) };
    const payload = await change({ variables: { input } }).catch(() => undefined);
    if (!payload?.run) return;
    toast.success(t("processRuns.deadlines.done"));
    onClose();
  };
  const failure = changing.payloadError
    ? t("processRuns.deadlines.conflict")
    : (error ?? changing.error) && t("processRuns.deadlines.failed");
  return (
    <Dialog open onOpenChange={(open) => !open && !changing.loading && onClose()}>
      <DialogContent closeLabel={t("processRuns.deadlines.close")}>
        <DialogHeader>
          <DialogTitle>{t("processRuns.deadlines.title")}</DialogTitle>
          <DialogDescription>{t("processRuns.deadlines.detail")}</DialogDescription>
        </DialogHeader>
        {!changes && !error && <Skeleton className="h-24 rounded-xl" />}
        {changes?.length === 0 && <p className="text-sm">{t("processRuns.deadlines.none")}</p>}
        {changes && changes.length > 0 && (
          <ul className="flex flex-col gap-3 text-sm">
            {changes.map(({ taskId, title, from, to, assignee }) => (
              <li key={taskId}>
                <p className="font-semibold [overflow-wrap:anywhere]">{title}</p>
                <p className="text-muted-foreground">
                  {assignee && `${personName(assignee)} · `}
                  {t("processRuns.deadlines.change", {
                    from: formatCalendarDate(from) ?? t("processRuns.deadlines.noDate"),
                    to: formatCalendarDate(to) ?? t("processRuns.deadlines.noDate"),
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="ghost" disabled={changing.loading} />}
          >
            {t("processRuns.deadlines.close")}
          </DialogClose>
          {changes && changes.length > 0 && (
            <Button disabled={changing.loading} onClick={() => void confirm()}>
              {t("processRuns.deadlines.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
