import { useCache } from "@getbroccoli/web-sdk/data";
import { MY_TASKS_QUERY, TaskDecision } from "@getbroccoli/web-sdk/tasks";
import { DialogFooter } from "@getbroccoli/web-sdk/ui";

import { TimeOffBookingPreviewDocument, WhosOutDocument } from "./__generated__/graphql";

import { forgetPersonTimeOff } from "./cache";
import type { DecisionTask } from "./decisionTaskOf";

type Props = {
  employeeId: string;
  task: DecisionTask;
  /** Closes the booking card once the decision is made or refused. */
  onClose: () => void;
};

/** The approver's Approve and Reject on a request's booking card, in place of cancelling it. */
export function BookingDecision({ employeeId, task, onClose }: Props) {
  const cache = useCache();
  return (
    <DialogFooter className="sm:justify-start">
      <TaskDecision
        task={task}
        refetch={DECIDED_REFETCH}
        // Also after a refusal: someone decided or withdrew it first, so the month reloads.
        onSettled={() => {
          forgetPersonTimeOff(cache, employeeId);
          onClose();
        }}
      />
    </DialogFooter>
  );
}

/** What a decision changes: the month, an open booking's clashes, Tasks; the figures go by cache. */
const DECIDED_REFETCH = [WhosOutDocument, TimeOffBookingPreviewDocument, MY_TASKS_QUERY];
