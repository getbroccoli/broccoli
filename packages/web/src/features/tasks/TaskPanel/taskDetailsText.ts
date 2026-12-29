import type { Outcome, TaskRow } from "../taskText";
import { formatTaskDay, outcomeText, personName, resultText } from "../taskText";
import { t } from "@/i18n";

/** What a finished task gave, as its header says it: its outcome, or its result as its form labels it. */
export function resultLine(task: TaskRow, outcome: Outcome | null): string {
  return outcome
    ? outcomeText(outcome)
    : t("tasks.panel.result", { result: resultText(task.result!) });
}

/** What finishing the task is: a decision, an answer or simply done. */
export function ifDoneTitle({ resultForm }: TaskRow, decides: boolean) {
  if (decides) return "tasks.panel.ifDecide";
  return resultForm ? "tasks.panel.ifAnswer" : "tasks.panel.ifDone";
}

/** Who learns of it once done: the asker, who sees a decision with its comment, or its process. */
export function ifDoneText(task: TaskRow, asked: boolean, decides: boolean): string {
  if (!task.askedBy || asked) {
    const goesOn = task.processRun && task.resultForm;
    return t(goesOn ? "tasks.panel.ifAnswerProcess" : "tasks.panel.ifDoneNobody");
  }
  const name = task.askedBy.firstName;
  return t(decides ? "tasks.panel.ifDecideAsker" : "tasks.panel.ifDoneAsker", { name });
}

/** Who asked, or how it ended; a process's task names its process in its own section instead. */
export function hasOrigin(task: TaskRow): boolean {
  return Boolean(task.askedBy) || task.status !== "TO_DO";
}

/** Who asked for the task, which has someone who asked. */
export function originLine(task: TaskRow, asked: boolean): string {
  const date = formatTaskDay(task.createdAt);
  if (asked) return t("tasks.panel.youAsked", { name: task.assignee.firstName, date });
  return t("tasks.panel.askedBy", { name: personName(task.askedBy), date });
}

/** "Decision sent to James. 2 approved · 1 rejected", without the counts until the answers are read. */
export function decisionSentText(
  name: string | null,
  items: readonly { code: string | null }[],
): string {
  const count = (code: string) => items.filter((item) => item.code === code).length;
  const [approved, rejected] = [count("approved"), count("rejected")];
  const counts = [
    approved > 0 && t("tasks.approval.countApproved", { count: String(approved) }),
    rejected > 0 && t("tasks.approval.countRejected", { count: String(rejected) }),
  ].filter(Boolean);
  const sent = name ? t("tasks.approval.sentTo", { name }) : t("tasks.approval.sent");
  return [sent, counts.join(" · ")].filter(Boolean).join(" ");
}

/** "3 items · asked by James Whitfield on 21 Dec 2026 · Due 24 Dec 2026", under an item approval's title. */
export function itemApprovalLine(task: TaskRow, itemCount: number): string {
  return [
    itemCount === 1
      ? t("tasks.approval.itemsOne")
      : t("tasks.approval.items", { count: String(itemCount) }),
    task.askedBy &&
      t("tasks.approval.askedByShort", {
        name: personName(task.askedBy),
        date: formatTaskDay(task.createdAt),
      }),
    task.dueDate && t("tasks.panel.due", { date: formatTaskDay(task.dueDate) }),
  ]
    .filter(Boolean)
    .join(" · ");
}
