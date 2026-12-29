import { toast } from "sonner";
import {
  PayloadFailure,
  type RefetchQuery,
  useCache,
  usePayloadMutation,
} from "@getbroccoli/web-sdk/data";
import type { MarkDoneOutcome } from "@getbroccoli/web-sdk/tasks";

import {
  DeleteTaskDocument,
  MarkTaskDoneDocument,
  MyTasksDocument,
  type TaskErrorFragment,
  type TaskResultInput,
} from "@/__generated__/graphql";
import { forgetModuleParts } from "@/features/employees";
import { t } from "@/i18n";

import { addTaskHistoryLine, forgetStaleTask } from "./cache";
import { taskOutcome } from "./taskText";

/**
 * Completes and deletes tasks, updating their cached records and reloading My tasks for steps a
 * completion creates. Refusals reload stale records; `refetch` adds affected queries outside Tasks.
 */
export function useTaskActions({ refetch }: { refetch?: RefetchQuery[] } = {}) {
  const cache = useCache();
  const [markDone, markDoneState] = usePayloadMutation(MarkTaskDoneDocument, {
    update: (cache, { data }) => {
      addTaskHistoryLine(cache, data?.tasks.markDone);
      // A decision's actions may change what a module shows of the person it is about.
      const subjectId = data?.tasks.markDone.task?.subject?.id;
      if (subjectId) forgetModuleParts(cache, subjectId);
    },
    refetch: [MyTasksDocument, ...(refetch ?? [])],
    // Today loses the completed button: its focus handoff must not wait for the next tasks.
    awaitRefetch: Boolean(refetch?.length),
  });
  const [deleteTask, deleteState] = usePayloadMutation(DeleteTaskDocument);

  const refused = (id: string) => (failure: unknown) => {
    const payloadError =
      failure instanceof PayloadFailure ? (failure.payloadError as TaskErrorFragment) : null;
    toast.error(payloadError ? payloadError.message : t("tasks.actionFailed"));
    if (payloadError) forgetStaleTask(cache, id);
  };

  return {
    isPending: markDoneState.loading || deleteState.loading,
    /**
     * Resolves DONE once marked done, REFUSED when the API refused it, such as for a change someone
     * made first, and FAILED when it may not have reached the API; a failure shows its reason.
     */
    markDone: (
      id: string,
      result?: TaskResultInput,
      options?: { forAssignee?: boolean; fromDialog?: boolean },
    ): Promise<MarkDoneOutcome> =>
      markDone({
        variables: {
          input: { id, result, ...options },
        },
      }).then(
        (payload) => {
          // A decision ends as its outcome: the person reads what they decided, not "Marked done".
          const outcome = payload.task && taskOutcome(payload.task);
          toast(outcome?.label ?? t("tasks.markedDone"), { id });
          return "DONE";
        },
        (failure: unknown) => {
          refused(id)(failure);
          return failure instanceof PayloadFailure ? "REFUSED" : "FAILED";
        },
      ),
    /** Resolves true once deleted, the task gone from the cache; a refusal shows and resolves false. */
    delete: (id: string) =>
      deleteTask({ variables: { input: { id } } }).then(
        () => {
          forgetStaleTask(cache, id);
          toast(t("tasks.deleted"));
          return true;
        },
        (failure: unknown) => {
          refused(id)(failure);
          return false;
        },
      ),
  };
}
