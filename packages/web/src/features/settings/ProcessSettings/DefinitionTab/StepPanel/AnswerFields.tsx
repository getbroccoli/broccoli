import { Button, Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import {
  addAnswer,
  type AnswerOption,
  type AnswerStyle,
  answerStyleOf,
  chooseAnswers,
  type DefinitionDraft,
  type ResultForm,
  type StepTask,
} from "../../definition";
import { CheckField, RemoveButton, SelectField } from "../../fields";

type Props = {
  task: StepTask;
  definition: DefinitionDraft;
  onChange: (resultForm: ResultForm | null) => void;
};

/** How the task is finished, with the answers the person picks from. */
export function AnswerFields({ task, definition, onChange }: Props) {
  const form = task.resultForm;
  const style = answerStyleOf(task);
  const changeOption = (index: number, option: AnswerOption) =>
    onChange({ ...form!, options: form!.options.with(index, option) });
  return (
    <div className="flex flex-col gap-3">
      <SelectField
        label={t("processBuilder.answers")}
        value={style}
        choices={STYLES}
        onChange={(next) => onChange(chooseAnswers(definition, task, next as AnswerStyle))}
      />
      {form?.options.map((option, index) => {
        const name = t("processBuilder.answers.one", { number: String(index + 1) });
        const id = `answer-${option.code}`;
        return (
          <div key={option.code} className="flex flex-col gap-1">
            <Label htmlFor={id} className="sr-only">
              {name}
            </Label>
            <div className="flex items-center gap-1">
              <Input
                id={id}
                value={option.label}
                placeholder={name}
                onChange={(event) => changeOption(index, { ...option, label: event.target.value })}
              />
              {style === "own" && form.options.length > FEWEST_ANSWERS && (
                <RemoveButton
                  name={option.label || name}
                  onRemove={() => onChange({ ...form, options: form.options.toSpliced(index, 1) })}
                />
              )}
            </div>
            <CheckField
              label={t("processBuilder.answers.comment")}
              checked={option.commentRequired}
              onChange={(commentRequired) => changeOption(index, { ...option, commentRequired })}
            />
          </div>
        );
      })}
      {form && style === "own" && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange(addAnswer(definition, form))}
        >
          {t("processBuilder.answers.add")}
        </Button>
      )}
    </div>
  );
}

const FEWEST_ANSWERS = 2;
const STYLES = (["none", "decision", "own"] as const).map((value) => ({
  value,
  label: t(`processBuilder.answers.${value}`),
}));
