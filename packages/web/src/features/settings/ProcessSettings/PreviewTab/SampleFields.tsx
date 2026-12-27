import { Button, DatePicker, Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type DraftView, fieldLabelOf } from "../definition";
import { SelectField } from "../fields";
import { SAMPLE_MANAGER, type SampleCase, type SampleEdits } from "../sampleCase";
import { SampleValueField } from "./SampleValueField";

type Props = {
  view: DraftView;
  sample: SampleCase;
  edits: SampleEdits;
  nameOf: (employeeId: string) => string | undefined;
  onEdit: (edits: SampleEdits) => void;
};

/** The made-up case: its day, person, dates and values. */
export function SampleFields({ view, sample, edits, nameOf, onEdit }: Props) {
  const startsOnDate = view.definition.trigger?.kind === "on_record_date";
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border border-border p-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{t("processPreview.example")}</h2>
        <p className="text-[13px] text-muted-foreground">{t("processPreview.example.hint")}</p>
      </div>
      {!startsOnDate && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="sample-day">{t("processPreview.day")}</Label>
          <div className="flex">
            <DatePicker
              id="sample-day"
              value={sample.day}
              placeholder={t("processPreview.day")}
              onChange={(day) => day && onEdit({ ...edits, day })}
            />
          </div>
        </div>
      )}
      {view.hasPerson && (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="sample-name">{t("processPreview.firstName")}</Label>
            <Input
              id="sample-name"
              value={sample.firstName}
              onChange={(event) => onEdit({ ...edits, firstName: event.target.value })}
            />
          </div>
          <SelectField
            label={t("processPreview.manager")}
            value={sample.managerId ?? NOBODY}
            choices={managerChoices(view, nameOf)}
            onChange={(id) => onEdit({ ...edits, managerId: id === NOBODY ? null : id })}
          />
        </>
      )}
      {Object.entries(sample.recordDates).map(([name, day]) => (
        <SampleValueField
          key={name}
          field={{ name, label: fieldLabelOf(view, name), kind: "date", options: [] }}
          value={day}
          onChange={(value) =>
            onEdit({ ...edits, recordDates: { ...edits.recordDates, [name]: value } })
          }
        />
      ))}
      {view.fields.map((field) => (
        <SampleValueField
          key={field.name}
          field={field}
          value={sample.values[field.name] ?? null}
          onChange={(value) =>
            onEdit({ ...edits, values: { ...edits.values, [field.name]: value } })
          }
        />
      ))}
      <Button variant="ghost" size="sm" className="-ml-2.5 self-start" onClick={() => onEdit({})}>
        {t("processPreview.reset")}
      </Button>
    </section>
  );
}

const NOBODY = "nobody";

/** A role's holder can be the manager too, to see one person asked twice. */
function managerChoices({ definition }: DraftView, nameOf: Props["nameOf"]) {
  const holders = new Map(
    definition.roles
      .filter(({ employeeId }) => employeeId)
      .map(({ employeeId, name }) => [employeeId, name]),
  );
  return [
    { value: SAMPLE_MANAGER, label: t("processPreview.manager.sample") },
    ...[...holders].map(([id, role]) => ({
      value: id,
      label: t("processPreview.manager.role", {
        name: nameOf(id) ?? t("processPreview.person.unknown"),
        role: role || t("processBuilder.role.unnamed"),
      }),
    })),
    { value: NOBODY, label: t("processPreview.manager.nobody") },
  ];
}
