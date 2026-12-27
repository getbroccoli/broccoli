import { Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type DraftView, shownText, type StepTask, storedText } from "../../definition";
import { CheckField, TEXTAREA_CLASS } from "../../fields";
import { DayFields } from "../DayFields";
import { dayAnchors } from "../dayAnchors";
import { AnswerFields } from "./AnswerFields";
import { AssigneeFields } from "./AssigneeFields";

type Props = {
  task: StepTask;
  view: DraftView;
  onChange: (task: StepTask) => void;
};

export function StepTaskFields({ task, view, onChange }: Props) {
  const { tokens } = view;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="step-title">{t("processBuilder.step.title")}</Label>
        <Input
          id="step-title"
          value={shownText(task.title, tokens)}
          placeholder={t("processBuilder.step.titlePlaceholder")}
          aria-describedby="step-tokens"
          onChange={(event) => onChange({ ...task, title: storedText(event.target.value, tokens) })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="step-notes">{t("processBuilder.step.notes")}</Label>
        <textarea
          id="step-notes"
          rows={3}
          value={shownText(task.description ?? "", tokens)}
          aria-describedby="step-tokens"
          onChange={(event) =>
            onChange({ ...task, description: storedText(event.target.value, tokens) || null })
          }
          className={TEXTAREA_CLASS}
        />
        {tokens.length > 0 && (
          <p id="step-tokens" className="text-[13px] text-muted-foreground">
            {t("processBuilder.step.tokens", {
              tokens: tokens.map(({ shown }) => shown).join(t("processBuilder.or")),
            })}
          </p>
        )}
      </div>
      <AssigneeFields
        assignee={task.assignee}
        view={view}
        onChange={(assignee) => onChange({ ...task, assignee })}
      />
      <DayFields
        legend={t("processBuilder.step.due")}
        day={task.due}
        anchors={dayAnchors(view, "due")}
        onChange={(due) => onChange({ ...task, due })}
      />
      <CheckField
        label={t("processBuilder.step.remind")}
        checked={task.remindWhenOverdue ?? false}
        onChange={(remindWhenOverdue) => onChange({ ...task, remindWhenOverdue })}
      />
      <AnswerFields
        task={task}
        definition={view.definition}
        onChange={(resultForm) => onChange({ ...task, resultForm })}
      />
    </>
  );
}
