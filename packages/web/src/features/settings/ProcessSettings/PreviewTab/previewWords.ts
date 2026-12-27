import { dayMonthYear } from "@getbroccoli/web-sdk/format";

import type { ProcessPreviewQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import {
  answerLabel,
  APPROVAL_STEP,
  type AssigneeRule,
  assigneeWords,
  clauseWords,
  dayWords,
  type DraftView,
  fieldLabelOf,
  stepTitle,
} from "../definition";
import { SAMPLE_MANAGER } from "../sampleCase";

export type Preview = NonNullable<ProcessPreviewQuery["processPreview"]["preview"]>;
export type PreviewTask = Preview["tasks"][number];
export type PreviewStep = Preview["steps"][number];

/** What the words need besides the preview itself. */
export interface PreviewContext {
  view: DraftView;
  firstName: string;
  /** An employee's name; undefined while unknown. */
  nameOf: (employeeId: string) => string | undefined;
}

/** A person of the example, made up or real. */
export function personWords(id: string, { view, firstName, nameOf }: PreviewContext): string {
  if (id === "sample:subject") return firstName;
  if (id === SAMPLE_MANAGER) return t("processPreview.person.manager", { name: firstName });
  if (id === "sample:owner") return t("processPreview.person.owner");
  if (id.startsWith(FIELD_PREFIX)) return fieldLabelOf(view, id.slice(FIELD_PREFIX.length));
  return nameOf(id) ?? t("processPreview.person.unknown");
}

/** Who gets the task, and for a real person or the subject the rule that chose them. */
export function whoWords(
  { assigneeId, assignedByJson }: Pick<PreviewTask, "assigneeId" | "assignedByJson">,
  context: PreviewContext,
): string {
  const person = personWords(assigneeId, context);
  if (assigneeId.startsWith("sample:") && assigneeId !== "sample:subject") return person;
  const rule = { ...(assignedByJson as AssigneeRule), otherwise: undefined };
  return t("processPreview.person.as", { person, rule: assigneeWords(rule, context.view) });
}

/** "Starts 25 Mar 2027, due 30 Mar 2027 (1 working day before Start date)". */
export function whenWords({ stepKey, startsOn, dueOn }: PreviewTask, { view }: PreviewContext) {
  const start = dayMonthYear(startsOn);
  const step = view.definition.steps.find(({ key }) => key === stepKey);
  if (!dueOn || step?.kind !== "task") return t("processPreview.task.noDue", { start });
  return t("processPreview.task.dates", {
    start,
    due: dayMonthYear(dueOn),
    rule: dayWords(step.task.due, view),
  });
}

/** Everything that let the task start, a sentence each. */
export function whyLines(
  { stepKey, startedBy }: Pick<PreviewTask, "stepKey" | "startedBy">,
  { view }: PreviewContext,
) {
  const step = view.definition.steps.find(({ key }) => key === stepKey);
  const causes = startedBy.map((cause) => {
    if (cause.stepKey === APPROVAL_STEP) {
      return t(`processPreview.task.approval.${approvalEnd(cause.result)}`);
    }
    return cause.result === null
      ? t("processPreview.task.afterDone", { step: stepTitle(cause.stepKey, view) })
      : t("processPreview.task.afterAnswer", {
          step: stepTitle(cause.stepKey, view),
          answer: answerLabel(cause.stepKey, cause.result, view),
        });
  });
  return [
    ...(causes.length > 0 ? causes : [t("processPreview.task.withProcess")]),
    ...(step?.startOn
      ? [t("processPreview.task.onDay", { day: dayWords(step.startOn, view) })]
      : []),
    ...(step?.onlyWhen ?? []).map((clause) =>
      t("processPreview.task.condition", { condition: clauseWords(clause, view) }),
    ),
  ];
}

/** Why a step has no task in this case. */
export function stepWords(
  { stepKey, status, skipReason, waitsFor }: PreviewStep,
  view: DraftView,
): string {
  if (skipReason === "CONDITION_NOT_MET") {
    const step = view.definition.steps.find(({ key }) => key === stepKey);
    const conditions = (step?.onlyWhen ?? []).map((clause) => clauseWords(clause, view));
    return t("processPreview.step.conditionNotMet", {
      condition: conditions.join(t("processPreview.and")),
    });
  }
  if (skipReason) return t(`processPreview.step.${skipReason}`);
  if (status === "STEP_NOT_REACHED") return t("processPreview.step.notReached");
  if (waitsFor.length === 0) return t("processPreview.step.waitingDay");
  const steps = waitsFor.map(({ stepKey, result }) => {
    if (stepKey === APPROVAL_STEP) {
      return t(`processPreview.step.waitsForApproval.${approvalEnd(result)}`);
    }
    return result === null
      ? t("processPreview.step.waitsForStep", { step: stepTitle(stepKey, view) })
      : t("processPreview.step.waitsForAnswer", {
          step: stepTitle(stepKey, view),
          answer: answerLabel(stepKey, result, view),
        });
  });
  return t("processPreview.step.waiting", { steps: steps.join(t("processPreview.and")) });
}

/** What the approval came to, or had to; a step may only need it decided. */
function approvalEnd(result: string | null | undefined) {
  return (result ?? "decided") as "approved" | "rejected" | "decided";
}

const FIELD_PREFIX = "sample:field:";
