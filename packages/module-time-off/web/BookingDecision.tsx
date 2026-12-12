import { useCache } from "@getbroccoli/web-sdk/data";
import { TaskDecision } from "@getbroccoli/web-sdk/tasks";
import { DialogFooter } from "@getbroccoli/web-sdk/ui";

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
        // The calendar is not open when the decision is made in Tasks, so the whole of the
        // person's time off reads again, also after a refusal that changed the month.
        refetch={[]}
        onSettled={() => {
          forgetPersonTimeOff(cache, employeeId);
          onClose();
        }}
      />
    </DialogFooter>
  );
}
