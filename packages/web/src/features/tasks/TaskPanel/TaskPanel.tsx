import { useQuery } from "@apollo/client/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button, cn, Sheet, SheetContent, SheetTitle, Skeleton } from "@getbroccoli/web-sdk/ui";

import {
  type TaskApprovalAttachmentPageQuery,
  TaskApprovalAttachmentPageDocument,
  type TaskPanelQuery,
  TaskPanelDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PanelCloseButton } from "./PanelCloseButton";
import { TaskDetails } from "./TaskDetails";

type Props = { taskId: string; onClose: () => void };

/**
 * One task over My tasks: what is asked and by whom on the left, what marking it done does and
 * where it came from on the right. Only its assignee and the person who asked open it.
 */
export function TaskPanel({ taskId, onClose }: Props) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { data, error, loading, previousData, refetch, fetchMore } = useQuery(TaskPanelDocument, {
    variables: { id: taskId },
    // A run moves on as its other tasks are done, which this task's cached copy never sees.
    fetchPolicy: "cache-and-network",
  });
  // A live read may empty the cache before it answers; the panel keeps showing its task meanwhile.
  const task = data === undefined && loading ? previousData?.task : data?.task;
  const loadMoreAttachments = () => {
    const after = task?.approval?.attachments?.attachments.pageInfo.endCursor;
    if (!after) return;
    void fetchMore({
      query: TaskApprovalAttachmentPageDocument,
      variables: { id: taskId, after },
      updateQuery: (current, { fetchMoreResult }) =>
        withAttachmentPage(current, fetchMoreResult, after),
    }).catch(() => toast.error(t("tasks.panel.attachmentsFailed")));
  };
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        aria-describedby={undefined}
        className={cn(PANEL, task?.approval?.items?.length && "max-w-[70rem]")}
      >
        {task ? (
          <TaskDetails
            task={task}
            onLoadMoreAttachments={loadMoreAttachments}
            onClose={onClose}
            onFinished={() => {
              if (mounted.current) onClose();
            }}
          />
        ) : (
          <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between gap-4">
              <SheetTitle className="text-base">
                {loading ? (
                  <Skeleton className="h-6 w-48" />
                ) : (
                  t(error ? "tasks.panel.loadFailed" : "tasks.panel.notFound")
                )}
              </SheetTitle>
              <PanelCloseButton />
            </div>
            {!loading && error && (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => void refetch()}
              >
                {t("tasks.retry")}
              </Button>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** The task as it was, with the page after `after` added to its approval's attachments. */
function withAttachmentPage(
  current: TaskPanelQuery,
  fetched: TaskApprovalAttachmentPageQuery,
  after: string,
): TaskPanelQuery {
  const shown = current.task?.approval?.attachments;
  const more = fetched.task?.approval?.attachments;
  const sameSubject = fetched.task?.approval?.recordId === current.task?.approval?.recordId;
  if (!shown || !more || !sameSubject) return current;
  if (shown.attachments.pageInfo.endCursor !== after) return current;
  return {
    ...current,
    task: current.task && {
      ...current.task,
      approval: current.task.approval && {
        ...current.task.approval,
        attachments: {
          ...more,
          attachments: {
            ...more.attachments,
            edges: [...shown.attachments.edges, ...more.attachments.edges],
          },
        },
      },
    },
  };
}

/** Full screen on a phone. */
const PANEL = "max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0";
