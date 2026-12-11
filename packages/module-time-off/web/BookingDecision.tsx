import { useCache } from "@getbroccoli/web-sdk/data";
import { TaskDecision } from "@getbroccoli/web-sdk/tasks";
import { DialogFooter } from "@getbroccoli/web-sdk/ui";

import { TimeOffBookingPreviewDocument, WhosOutDocument } from "./__generated__/graphql";

import { forgetPersonTimeOff, forgetPersonTimeOffFigures } from "./cache";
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
        onSettled={(outcome) => {
          if (outcome === "REFUSED") forgetPersonTimeOff(cache, employeeId);
          else forgetPersonTimeOffFigures(cache, employeeId);
          onClose();
        }}
      />
    </DialogFooter>
  );
}

/** Refresh the calendar and an open booking's clashes together, once the decision succeeds. */
const DECIDED_REFETCH = [WhosOutDocument, TimeOffBookingPreviewDocument];
