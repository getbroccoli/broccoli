import { t } from "@/i18n";

import type { AfterEntry, DraftView, Step } from "../../definition";
import { CheckField, SelectField } from "../../fields";
import { ConditionFields } from "../ConditionFields";
import { DayFields } from "../DayFields";
import { dayAnchors } from "../dayAnchors";
import { StepLinks } from "./StepLinks";

type Props = {
  step: Step;
  view: DraftView;
  onChange: (step: Step) => void;
};

/** When a step starts: the steps it waits for, its day, its conditions, and what has it done again. */
export function StepStartFields({ step, view, onChange }: Props) {
  const waitsFor = step.after.filter(({ again }) => !again);
  const repeatedBy = step.after.filter(({ again }) => again);
  const link = (entries: AfterEntry[], others: AfterEntry[]) =>
    onChange({ ...step, after: [...entries, ...others] });
  return (
    <section className="flex flex-col gap-5 border-t border-border pt-5">
      <h3 className="text-sm font-semibold">{t("processBuilder.step.start")}</h3>
      <StepLinks
        legend={t("processBuilder.step.waitsFor")}
        hint={waitsFor.length === 0 ? t("processBuilder.step.waitsFor.none") : undefined}
        addLabel={t("processBuilder.step.waitsFor.add")}
        links={waitsFor}
        stepKey={step.key}
        offersApproval
        view={view}
        onChange={(links) => link(links, repeatedBy)}
      />
      {waitsFor.length > 1 && (
        <SelectField
          label={t("processBuilder.step.join")}
          value={step.join}
          choices={JOINS}
          onChange={(join) => onChange({ ...step, join: join as Step["join"] })}
        />
      )}
      <div className="flex flex-col gap-3">
        <CheckField
          label={t("processBuilder.step.startOn")}
          checked={Boolean(step.startOn)}
          onChange={(isOn) => onChange({ ...step, startOn: isOn ? firstDay(view) : undefined })}
        />
        {step.startOn && (
          <DayFields
            legend={t("processBuilder.start.offset")}
            day={step.startOn}
            anchors={dayAnchors(view, "start")}
            onChange={(startOn) => onChange({ ...step, startOn })}
          />
        )}
      </div>
      <ConditionFields
        legend={t("processBuilder.step.onlyWhen")}
        hint={t("processBuilder.step.onlyWhen.hint")}
        clauses={step.onlyWhen ?? []}
        view={view}
        onChange={(onlyWhen) => onChange({ ...step, onlyWhen })}
      />
      <StepLinks
        legend={t("processBuilder.step.again")}
        hint={t("processBuilder.step.again.hint")}
        addLabel={t("processBuilder.step.again.add")}
        links={repeatedBy}
        stepKey={step.key}
        view={view}
        onChange={(links) =>
          link(
            waitsFor,
            links.map((entry) => ({ ...entry, again: true })),
          )
        }
      />
    </section>
  );
}

const JOINS = (["all", "any"] as const).map((value) => ({
  value,
  label: t(`processBuilder.step.join.${value}`),
}));

function firstDay({ recordType, definition: { trigger } }: DraftView): Step["startOn"] {
  const field =
    trigger?.kind === "on_record_date" ? trigger.dateField : recordType?.dateFields[0]?.name;
  return {
    amount: 0,
    unit: "calendar_days",
    from: field ? { recordDate: field } : "process_start",
  };
}
