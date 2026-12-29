import { type Outcome, taskOutcome, type TaskRow } from "./taskText";

/** Today lists the decisions of the last week; older ones leave the card. */
const DECIDED_FOR_YOU_DAYS = 7;

/** A big company asks many things; Today names the first few decisions. */
const DECIDED_FOR_YOU_SHOWN = 5;

/** A decision the viewer asked for, as Today's "Decided for you" card lists it. */
export type DecidedTask = {
  task: TaskRow;
  outcome: Outcome;
};

/**
 * The outcomes of the tasks this person asked for in the last week, newest first and at most a few:
 * what Today shows as "Decided for you", with no read state, so they leave after the week.
 */
export function decidedForYou(
  tasks: readonly TaskRow[],
  viewerId: string | null,
  now: Date,
): DecidedTask[] {
  if (viewerId === null) return [];
  const since = now.getTime() - DECIDED_FOR_YOU_DAYS * 24 * 60 * 60 * 1000;
  return tasks
    .flatMap((task) => {
      const outcome = taskOutcome(task);
      if (task.askedBy?.id !== viewerId || !outcome) return [];
      const decidedAt = new Date(outcome.decidedAt).getTime();
      return decidedAt < since ? [] : [{ task, outcome, decidedAt }];
    })
    .sort((a, b) => b.decidedAt - a.decidedAt)
    .slice(0, DECIDED_FOR_YOU_SHOWN)
    .map(({ task, outcome }) => ({ task, outcome }));
}
