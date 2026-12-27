import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import {
  answerStyleOf,
  type Approval,
  approvalOf,
  APPROVED,
  type DefinitionDraft,
  type DraftView,
  stepTitle,
} from "../definition";
import { CheckField, SelectField } from "../fields";

type Props = {
  view: DraftView;
  onChange: (definition: DefinitionDraft) => void;
};

/** Which decisions the process counts, and how many of them must approve. */
export function ApprovalPanel({ view, onChange }: Props) {
  const { definition } = view;
  const { approval } = definition;
  const deciders = approval?.steps ?? [];
  // A step that decides already stays listed when it can approve no more, so it can be taken out.
  const offered = definition.steps
    .filter(
      (step) =>
        deciders.includes(step.key) ||
        (step.kind === "task" && answerStyleOf(step.task) === "decision"),
    )
    .map(({ key }) => key);
  const change = (next: Approval | null) => onChange({ ...definition, approval: next });
  const toggle = (key: string, isDecider: boolean) =>
    change(
      approvalOf(
        approval ?? { steps: [], needed: "all", approvedBy: APPROVED },
        offered.filter((one) => (one === key ? isDecider : deciders.includes(one))),
      ),
    );
  return (
    <>
      <p className="text-[13px] text-muted-foreground">{t("processBuilder.approval.hint")}</p>
      {offered.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("processBuilder.approval.noSteps")}</p>
      ) : (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2 text-sm font-medium">{t("processBuilder.approval.steps")}</legend>
          {offered.map((key) => (
            <CheckField
              key={key}
              label={stepTitle(key, view)}
              checked={deciders.includes(key)}
              onChange={(checked) => toggle(key, checked)}
            />
          ))}
        </fieldset>
      )}
      {approval && (
        <>
          <SelectField
            label={t("processBuilder.approval.needed")}
            value={approval.needed === deciders.length ? "all" : String(approval.needed)}
            choices={neededChoices(deciders.length)}
            onChange={(needed) =>
              change({ ...approval, needed: needed === "all" ? needed : Number(needed) })
            }
          />
          <Button
            type="button"
            variant="ghost"
            className="-ml-2.5 self-start text-destructive"
            onClick={() => change(null)}
          >
            {t("processBuilder.approval.remove")}
          </Button>
        </>
      )}
    </>
  );
}

function neededChoices(deciders: number) {
  const some = Array.from({ length: deciders - 1 }, (_, index) => String(index + 1));
  return [
    { value: "all", label: t("processBuilder.approval.needed.all") },
    ...some.map((needed) => ({
      value: needed,
      label: t("processBuilder.approval.needed.some", { needed, all: String(deciders) }),
    })),
  ];
}
