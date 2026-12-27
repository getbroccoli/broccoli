import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import {
  type AfterEntry,
  answersOf,
  APPROVAL_STEP,
  type DraftView,
  stepTitle,
} from "../../definition";
import { RemoveButton, SelectField } from "../../fields";

type Props = {
  legend: string;
  hint?: string;
  addLabel: string;
  links: readonly AfterEntry[];
  /** The step they belong to, which cannot name itself. */
  stepKey: string;
  /** Whether they may name the approval as a whole. */
  offersApproval?: boolean;
  view: DraftView;
  onChange: (links: AfterEntry[]) => void;
};

/** Other steps this one follows, each after any answer or one in particular. */
export function StepLinks(props: Props) {
  const { legend, hint, addLabel, links, stepKey, offersApproval, view, onChange } = props;
  const { steps, approval } = view.definition;
  const others = steps.map(({ key }) => key).filter((key) => key !== stepKey);
  // A step that decides the approval cannot wait for it.
  if (offersApproval && approval && !approval.steps.includes(stepKey)) others.push(APPROVAL_STEP);
  const step = steps.find(({ key }) => key === stepKey);
  const linked = new Set(step?.after.map((link) => link.step));
  const unused = others.find((key) => !linked.has(key));
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
      {links.map((link, index) => {
        const answers = answersOf(link.step, view);
        return (
          <div key={index} className="flex flex-col gap-2 rounded-lg border border-border p-2">
            <div className="grid grid-cols-[1fr_auto] items-center gap-1">
              <SelectField
                label={t("processBuilder.step.waitsFor.step")}
                labelHidden
                value={link.step}
                choices={others.map((key) => ({ value: key, label: stepTitle(key, view) }))}
                onChange={(step) => onChange(links.with(index, { ...link, step, when: null }))}
              />
              <RemoveButton
                name={stepTitle(link.step, view)}
                onRemove={() => onChange(links.toSpliced(index, 1))}
              />
            </div>
            {(answers.length > 0 || link.when) && (
              <SelectField
                label={t("processBuilder.step.waitsFor.answer")}
                labelHidden
                value={link.when?.result ?? ANY}
                choices={[{ value: ANY, label: anyLabel(link.step) }, ...answers]}
                onChange={(result) =>
                  onChange(links.with(index, { ...link, when: result === ANY ? null : { result } }))
                }
              />
            )}
          </div>
        );
      })}
      {unused && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...links, { step: unused, when: null }])}
        >
          {addLabel}
        </Button>
      )}
    </fieldset>
  );
}

/** No answer's code is empty. */
const ANY = "";

function anyLabel(stepKey: string): string {
  return stepKey === APPROVAL_STEP
    ? t("processBuilder.approval.decided")
    : t("processBuilder.step.waitsFor.any");
}
