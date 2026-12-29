import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { clearTaskDecisionDraft, taskDecisionDraftKey } from "@getbroccoli/web-sdk/tasks";

import {
  ApproveTasksDocument,
  MyTasksDocument,
  type TaskErrorFragment,
} from "@/__generated__/graphql";
import { forgetHistoryOf } from "@/apollo";
import { forgetModuleParts } from "@/features/employees";
import { t } from "@/i18n";

import { forgetStaleTasks } from "./cache";

/**
 * Bulk approve open approval tasks, reporting each failed request and reloading Tasks. Decided
 * tasks the person may read merge into the cache; the others and the failed ones read again.
 */
export function useApproveTasks(userId: string) {
  const [approveTasks, state] = usePayloadMutation(ApproveTasksDocument, {
    refetch: [MyTasksDocument],
    update: (cache, { data }) => {
      const approval = data?.tasks.approve;
      if (!approval) return;
      const readable = new Set(approval.decided.map(({ id }) => id));
      for (const id of readable) forgetHistoryOf(cache, { type: "task", id });
      forgetStaleTasks(cache, [
        ...approval.decidedIds.filter((id) => !readable.has(id)),
        ...approval.failed.map(({ taskId }) => taskId),
      ]);
      // A decision's actions may change what a module shows of the person it is about.
      const subjectIds = approval.decided.flatMap(({ subject }) => (subject ? [subject.id] : []));
      for (const subjectId of new Set(subjectIds)) forgetModuleParts(cache, subjectId);
    },
  });
  const approve = async (ids: readonly string[]) => {
    try {
      const payload = await approveTasks({
        variables: { input: { ids: [...ids] } },
      });
      for (const taskId of payload.decidedIds) {
        clearTaskDecisionDraft(taskDecisionDraftKey({ userId, taskId }));
      }
      return payload;
    } catch (failure) {
      const payloadError =
        failure instanceof PayloadFailure ? (failure.payloadError as TaskErrorFragment) : null;
      toast.error(payloadError ? payloadError.message : t("tasks.actionFailed"));
      return null;
    }
  };
  return { approve, isPending: state.loading };
}
