import { t } from "@/i18n";

import { type Outcome, personName, taskOutcome, type TaskRow } from "./taskText";

/** Today lists the decisions of the last week; older ones leave the card. */
const DECIDED_FOR_YOU_DAYS = 7;

/** A big company asks many things; Today names the first few decisions. */
const DECIDED_FOR_YOU_SHOWN = 5;

/** A decision the viewer asked for, as Today's "Decided for you" card lists it. */
export type DecidedTask = {
  task: TaskRow;
  /** "Mark Davies rejected: Approve Ben's bike-to-work request: Brompton". */
  entry: string;
  /** The decider's reason, shown after the entry; null when they gave none. */
  comment: string | null;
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
      return decidedAt < since
        ? []
        : [{ task, outcome, decidedAt, entry: entryText(task, viewerId, outcome) }];
    })
    .sort((a, b) => b.decidedAt - a.decidedAt)
    .slice(0, DECIDED_FOR_YOU_SHOWN)
    .map(({ task, outcome, entry }) => ({ task, entry, comment: outcome.comment }));
}

/** "Mark Davies rejected: …"; a decision the viewer gave themselves reads "You approved: …". */
function entryText(task: TaskRow, viewerId: string, outcome: Outcome): string {
  const name = !outcome.decidedBy
    ? t("today.decidedForYou.someone")
    : outcome.decidedBy.id === viewerId
      ? t("tasks.you")
      : personName(outcome.decidedBy);
  return t("today.decidedForYou.entry", {
    name,
    outcome: lowercaseFirst(outcome.label),
    title: task.title,
  });
}

function lowercaseFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
