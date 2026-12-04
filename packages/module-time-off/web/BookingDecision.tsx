import { useCache } from "@getbroccoli/web-sdk/data";
import { TaskDecision } from "@getbroccoli/web-sdk/tasks";
import { DialogFooter } from "@getbroccoli/web-sdk/ui";

import { TimeOffBookingPreviewDocument } from "./__generated__/graphql";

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

/** An open booking's clashes; onSettled invalidates the calendar and the person's figures. */
const DECIDED_REFETCH = [TimeOffBookingPreviewDocument];
