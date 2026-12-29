import { Navigate } from "@tanstack/react-router";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useRef } from "react";

import { SubmitTaskPageResultDocument, type TaskPageQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetTaskPage } from "./cache";
import { PageView } from "@/features/pageView";

type Props = { taskPage: NonNullable<TaskPageQuery["taskPage"]> };

/**
 * The page a process's task gives the viewer: its result marks the task done and moves the run on,
 * to the viewer's next page when it is theirs too, else back to the app.
 */
export function TaskPageView({ taskPage: { task, process, page } }: Props) {
  const [submit, submitted] = usePayloadMutation(SubmitTaskPageResultDocument, {
    // The task moved on: going back to this page must ask the server, not show the answered page.
    update: (cache) => forgetTaskPage(cache, task.id),
  });
  // One result at a time: a row's click is no control the fieldset disables.
  const submitting = useRef(false);
  const answered = submitted.data?.processes.submitTaskPageResult;
  // Navigating as the page draws, so a person who left stays where they went.
  if (answered?.nextTaskId) {
    return <Navigate to="/tasks/$taskId/page" params={{ taskId: answered.nextTaskId }} />;
  }
  if (answered?.task) return <Navigate to="/" />;

  const giveResult = (result: string, state: unknown) => {
    if (submitting.current) return;
    submitting.current = true;
    void submit({
      variables: { input: { taskId: task.id, visit: page.visit, result, stateJson: state } },
    })
      // A failure shows through `payloadError` or `error`.
      .catch(() => undefined)
      .finally(() => (submitting.current = false));
  };
  const failed = submitted.error ?? submitted.payloadError;
  // No longer the viewer's, or answered or stuck meanwhile: pressing again cannot help.
  const failures: Record<string, string> = {
    NotFoundError: t("processes.task.gone"),
    ConflictError: t("processes.task.conflict"),
    InvalidInputError: t("processes.page.resultRefused"),
    UnavailableError: t("processes.page.busy"),
  };
  const failure =
    failures[submitted.payloadError?.__typename ?? ""] ?? t("processes.page.resultFailed");
  return (
    // Disabled while a result is on its way, so a second press cannot answer the same visit.
    <fieldset disabled={submitted.loading} className="flex min-w-0 flex-col gap-4">
      {failed && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          {failure}
        </p>
      )}
      <PageView
        spec={page.specJson}
        state={page.stateJson}
        focusHeading={false}
        actions={{ kind: "process", onResult: giveResult }}
        ids={{ moduleId: process.moduleId, processKey: process.key, stepKey: page.stepKey }}
      />
    </fieldset>
  );
}
