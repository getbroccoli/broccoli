import { t } from "@/i18n";

import type { ShownWhenDraft } from "./customFieldDraft";

type Rule = { field: string; values: readonly string[] } | null;
type Option = { id: string; label: string; active?: boolean };

/** The fields of a record a Settings drawer and table read rules against. */
export type ShownRuleRecord = {
  builtInFields: readonly {
    name: string;
    label: string;
    kind: string;
    options: readonly Option[];
    to?: string | null;
    shownWhen?: Rule;
  }[];
  fields: readonly {
    id: string;
    label: string;
    type: string;
    active: boolean;
    sensitive: boolean;
    options: readonly Option[];
    shownWhen?: Rule;
  }[];
};

/** A field another field may show by: its choice options, or the record type its link points at. */
export type ShownController = {
  id: string;
  label: string;
  options: readonly Option[];
  to: string | null;
};

/**
 * The fields a field may show by, as the server accepts them: choice fields with options, link
 * fields, and ordinary active custom choice fields, none with a rule of its own nor the field itself.
 */
export function shownControllers(
  record: ShownRuleRecord,
  fieldId: string | null,
): ShownController[] {
  const builtIn = record.builtInFields
    .filter((field) => !field.shownWhen)
    .filter(
      (field) => (field.kind === "CHOICE" && field.options.length > 0) || field.kind === "LINK",
    )
    .map((field) => ({
      id: field.name,
      label: field.label,
      options: field.options,
      to: field.to ?? null,
    }));
  const custom = record.fields
    .filter((field) => field.id !== fieldId && !field.shownWhen)
    .filter((field) => field.type === "CHOICE" && field.active && !field.sensitive)
    .map((field) => ({ id: field.id, label: field.label, options: field.options, to: null }));
  return [...builtIn, ...custom];
}

/** A rule as the table and drawers read it, such as "Right to work is Visa or Settled status". */
export function shownText(
  rule: ShownWhenDraft,
  record: ShownRuleRecord,
  titles: Readonly<Record<string, string>>,
): string {
  const controller = controllerOf(record, rule.field);
  const labelOf = (value: string) =>
    controller?.options.find((option) => option.id === value)?.label ?? titles[value] ?? value;
  return t("settings.customFields.shown.rule", {
    field: shownFieldLabel(record, rule.field),
    values: rule.values.map(labelOf).join(t("settings.customFields.shown.or")),
  });
}

/**
 * The values a controller offers: its linked records by title, or its active options and the
 * inactive ones the rule already names, so a saved rule stays readable and can be unticked.
 */
export function shownValues(
  controller: ShownController | null,
  titles: Readonly<Record<string, string>>,
  ticked: readonly string[],
): Option[] {
  if (!controller) return [];
  if (controller.to) return Object.entries(titles).map(([id, label]) => ({ id, label }));
  return controller.options.filter(({ id, active }) => active !== false || ticked.includes(id));
}

/** The label of the field a rule names, or its id once the record no longer has it. */
export function shownFieldLabel(record: ShownRuleRecord, fieldId: string): string {
  return controllerOf(record, fieldId)?.label ?? fieldId;
}

function controllerOf(record: ShownRuleRecord, fieldId: string) {
  return (
    record.fields.find((field) => field.id === fieldId) ??
    record.builtInFields.find((field) => field.name === fieldId)
  );
}

/** Which fields show by this one, as the drawer says in place of a picker; null when none does. */
export function shownByText(record: ShownRuleRecord, fieldId: string): string | null {
  const shownBy = record.fields.filter((field) => field.shownWhen?.field === fieldId);
  if (shownBy.length === 0) return null;
  return t("settings.customFields.shown.shownBy", {
    fields: shownBy.map(({ label }) => label).join(", "),
  });
}

/** Why a saved rule's field no longer decides, and what the admin can do about it. */
export function stuckRuleText(
  rule: ShownWhenDraft,
  record: ShownRuleRecord,
  titles: Readonly<Record<string, string>>,
): string {
  const field = record.fields.find(({ id }) => id === rule.field);
  const key =
    field?.active === false
      ? "settings.customFields.shown.stuckInactive"
      : field?.sensitive
        ? "settings.customFields.shown.stuckSensitive"
        : "settings.customFields.shown.stuck";
  return t(key, {
    field: shownFieldLabel(record, rule.field),
    rule: shownText(rule, record, titles),
  });
}
