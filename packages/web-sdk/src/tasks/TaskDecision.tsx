import { useState } from "react";

import type { RefetchQuery } from "../data";
import type { TaskResultInput } from "../graphql";
import { useAppTaskActions, type TaskDecisionForm, type MarkDoneOutcome } from "./taskActions";
import { TaskResultButtons } from "./TaskResultButtons";
import { TaskResultForm } from "./TaskResultForm";

type Props = {
  task: { id: string; resultForm: TaskDecisionForm };
  /** Active queries a decision changes, refetched once it is made, before `onSettled`. */
  refetch: RefetchQuery[];
  /**
   * Runs once the decision is made, or refused because the task changed meanwhile; after a failure
   * that may not have reached the API, the form stays, with its comment, to try again.
   */
  onSettled: (outcome: Exclude<MarkDoneOutcome, "FAILED">) => void;
};

/**
 * A task's result form outside its panel, such as Approve and Reject on the time off it asks to
 * decide: buttons or choices, and a comment when the chosen option requires one.
 */
export function TaskDecision({ task, refetch, onSettled }: Props) {
  const actions = useAppTaskActions({ refetch });
  const [chosenCode, setChosenCode] = useState<string | null>(null);
  const form = task.resultForm;
  const finish = (result: TaskResultInput) =>
    void actions
      .markDone(task.id, result)
      .then((outcome) => outcome !== "FAILED" && onSettled(outcome));

  return (
    <div className="flex flex-col gap-3">
      {form.display === "BUTTONS" && (
        <TaskResultButtons
          options={form.options}
          chosenCode={chosenCode}
          isPending={actions.isPending}
          onChoose={(option) =>
            option.commentRequired
              ? setChosenCode(option.code)
              : finish({ code: option.code, comment: null })
          }
        />
      )}
      <TaskResultForm
        form={form}
        chosenCode={chosenCode}
        onChoose={setChosenCode}
        isPending={actions.isPending}
        onSend={finish}
      />
    </div>
  );
}
