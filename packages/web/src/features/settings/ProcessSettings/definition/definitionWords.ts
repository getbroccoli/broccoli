import { t } from "@/i18n";

import { APPROVED, REJECTED } from "./definitionEdits";
import { type DraftView, fieldLabelOf } from "./draftView";
import { shownText } from "./fieldTokens";
import {
  APPROVAL_STEP,
  type AssigneeRule,
  type Clause,
  type StepDay,
  type TaskStep,
} from "./processDefinition";

/** What starts the process, such as "5 working days before Start date". */
export function triggerWords(view: DraftView): string {
  const { trigger } = view.definition;
  if (!trigger) return t("processBuilder.start.none");
  if (trigger.kind === "on_form") {
    return t(`processBuilder.start.form.${trigger.about}`);
  }
  if (trigger.kind === "on_event") {
    return t("processBuilder.start.event", { event: view.eventLabel });
  }
  return dayWords({ ...trigger.offset, from: { recordDate: trigger.dateField } }, view);
}

/** Who gets a task, such as "Their manager, or else the workspace owner". */
export function assigneeWords({ otherwise, ...rule }: AssigneeRule, view: DraftView): string {
  const person = ruleWords(rule, view);
  if (!otherwise) return person;
  const fallback = assigneeWords(otherwise, view);
  return t("processBuilder.assignee.orElse", {
    person,
    fallback: otherwise.kind === "process_role" ? fallback : lowerFirst(fallback),
  });
}

/** A day counted from another, such as "5 working days before Start date". */
export function dayWords({ amount, unit, from = "process_start" }: StepDay, view: DraftView) {
  const isRecordDate = typeof from === "object";
  if (amount === 0) {
    if (isRecordDate) {
      return t("processBuilder.day.on", { date: fieldLabelOf(view, from.recordDate) });
    }
    return t(`processBuilder.day.on.${from}`);
  }
  const count = String(Math.abs(amount));
  const days = t(`processBuilder.day.${unit}.${count === "1" ? "one" : "many"}`, { count });
  const anchor = isRecordDate
    ? fieldLabelOf(view, from.recordDate)
    : t(`processBuilder.day.anchor.${from}`);
  return t(amount < 0 ? "processBuilder.day.before" : "processBuilder.day.after", { days, anchor });
}

/** A condition as a sentence, such as "Status is not Open or Closed". */
export function clauseWords({ field, in: any, notIn, withinDays }: Clause, view: DraftView) {
  const known = view.fields.find(({ name }) => name === field);
  const label = known?.label || t("processBuilder.condition.unnamedField");
  if (withinDays !== undefined) {
    return t("processBuilder.condition.sentence.soon", { field: label, days: String(withinDays) });
  }
  const values = (any ?? notIn ?? []).map(
    (value) =>
      known?.options.find((option) => option.value === value)?.label ??
      (value || t("processBuilder.condition.empty")),
  );
  return t(any ? "processBuilder.condition.sentence.is" : "processBuilder.condition.sentence.not", {
    field: label,
    values: values.join(t("processBuilder.or")),
  });
}

/** A step's title as the admin reads it. */
export function stepTitle(stepKey: string, { definition, tokens }: DraftView): string {
  if (stepKey === APPROVAL_STEP) return t("processBuilder.approval");
  const step = definition.steps.find(({ key }) => key === stepKey);
  if (step?.kind === "action") return t("processBuilder.step.action");
  return shownText(step?.task.title ?? "", tokens).trim() || t("processBuilder.step.untitled");
}

/** What a result is called; the code itself when the step no longer offers it. */
export function answerLabel(stepKey: string, code: string, view: DraftView): string {
  return answersOf(stepKey, view).find((answer) => answer.value === code)?.label ?? code;
}

/** The answers others can wait for; none for a step that is just done. */
export function answersOf(stepKey: string, { definition }: DraftView) {
  if (stepKey === APPROVAL_STEP) {
    return ([APPROVED, REJECTED] as const).map((value) => ({
      value,
      label: t(`processBuilder.approval.${value}`),
    }));
  }
  const step = definition.steps.find(({ key }) => key === stepKey) as TaskStep | undefined;
  const options = step?.task?.resultForm?.options ?? [];
  return options.map(({ code, label }) => ({ value: code, label: label || code }));
}

function ruleWords({ kind, role, field }: Omit<AssigneeRule, "otherwise">, view: DraftView) {
  if (kind === "process_role") {
    const named = view.definition.roles.find(({ key }) => key === role)?.name.trim();
    return named || t("processBuilder.role.unnamed");
  }
  if (kind === "record_employee") return fieldLabelOf(view, field ?? "");
  return t(`processBuilder.assignee.${kind}`);
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
