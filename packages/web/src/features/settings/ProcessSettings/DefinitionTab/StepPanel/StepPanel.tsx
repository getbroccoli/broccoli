import { Trash } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import {
  changeStep,
  type DefinitionDraft,
  type DraftView,
  removeStep,
  type Step,
} from "../../definition";
import { StepStartFields } from "./StepStartFields";
import { StepTaskFields } from "./StepTaskFields";

type Props = {
  step: Step;
  view: DraftView;
  onChange: (definition: DefinitionDraft) => void;
  /** After the step is gone, so the panel shows something else. */
  onRemoved: () => void;
};

/** A step's settings: what to do, who does it and by when, then when it starts. */
export function StepPanel({ step, view, onChange, onRemoved }: Props) {
  const change = (changed: Step) => onChange(changeStep(view.definition, changed));
  return (
    <>
      {step.kind === "task" ? (
        <StepTaskFields
          task={step.task}
          view={view}
          onChange={(task) => change({ ...step, task })}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t("processBuilder.step.action.detail")}</p>
      )}
      <StepStartFields step={step} view={view} onChange={change} />
      <Button
        type="button"
        variant="ghost"
        className="-ml-2.5 self-start text-destructive"
        onClick={() => {
          onChange(removeStep(view.definition, step.key));
          onRemoved();
        }}
      >
        <Trash aria-hidden />
        {t("processBuilder.step.remove")}
      </Button>
    </>
  );
}
