import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ShownWhenDraft } from "./customFieldDraft";
import {
  type ShownRuleRecord,
  shownControllers,
  shownByText,
  shownFieldLabel,
  shownText,
  shownValues,
  stuckRuleText,
} from "./shownRule";
import { useLinkTitles } from "./useLinkTitles";

/** A rule read aloud, its link values named by their records' titles. */
export function ShownRuleText({ rule, record }: { rule: ShownWhenDraft; record: ShownRuleRecord }) {
  const to = record.builtInFields.find(({ name }) => name === rule.field)?.to;
  return <>{shownText(rule, record, useLinkTitles(to))}</>;
}

type Props = {
  record: ShownRuleRecord;
  fieldId: string | null;
  rule: ShownWhenDraft | null;
  disabled: boolean;
  onChange: (rule: ShownWhenDraft | null) => void;
};

/** "Show only when": a choice or link field of the record, then the values that show the field. */
export function ShownWhenPicker({ record, fieldId, rule, disabled, onChange }: Props) {
  const controllers = shownControllers(record, fieldId);
  const controller = controllers.find(({ id }) => id === rule?.field) ?? null;
  const titles = useLinkTitles(controller?.to);
  const shownBy = fieldId && !rule ? shownByText(record, fieldId) : null;
  if (shownBy) {
    return (
      <div className="flex flex-col gap-2 border-t border-border pt-6">
        <p className="text-sm leading-none font-medium">{t("settings.customFields.shown.label")}</p>
        <p className="text-[13px] text-muted-foreground">{shownBy}</p>
      </div>
    );
  }
  if (controllers.length === 0 && !rule) return null;
  const values = shownValues(controller, titles, rule?.values ?? []);
  const toggle = (value: string, ticked: boolean) => {
    if (!rule) return;
    const kept = rule.values.filter((held) => held !== value);
    onChange({ ...rule, values: ticked ? [...kept, value] : kept });
  };
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-6">
      <Label htmlFor="custom-field-shown">{t("settings.customFields.shown.label")}</Label>
      <select
        id="custom-field-shown"
        className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        value={rule?.field ?? ""}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.value ? { field: event.target.value, values: [] } : null)
        }
      >
        <option value="">{t("settings.customFields.shown.alwaysOption")}</option>
        {controllers.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
        {/* A saved rule whose field can no longer decide stays visible, so "Always show" clears it. */}
        {rule && !controller && (
          <option value={rule.field} disabled>
            {t("settings.customFields.shown.cannotDecide", {
              field: shownFieldLabel(record, rule.field),
            })}
          </option>
        )}
      </select>
      {rule && controller && (
        <fieldset className="flex flex-col gap-1 rounded-lg border border-border px-3 py-2">
          <legend className="sr-only">{t("settings.customFields.shown.values")}</legend>
          {values.length === 0 && (
            <p className="py-1 text-sm text-muted-foreground">
              {t("settings.customFields.shown.noRecords", { field: controller.label })}
            </p>
          )}
          {values.length > 0 && rule.values.length === 0 && (
            <p className="py-1 text-[13px] text-muted-foreground">
              {t("settings.customFields.shown.valuesRequired")}
            </p>
          )}
          {values.map(({ id, label }) => (
            <Label key={id} className="flex items-center gap-2 py-1 text-sm font-normal">
              <Checkbox
                checked={rule.values.includes(id)}
                disabled={disabled}
                onCheckedChange={(ticked: boolean) => toggle(id, ticked)}
              />
              <span className="min-w-0 wrap-break-word">{label}</span>
            </Label>
          ))}
        </fieldset>
      )}
      <p className="text-[13px] text-muted-foreground">
        {rule && !controller
          ? stuckRuleText(rule, record, titles)
          : t("settings.customFields.shown.hint")}
      </p>
    </div>
  );
}
