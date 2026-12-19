import { t } from "../i18n";

/** A field an asset shows only for one category, and where it was declared. */
export interface CategoryField {
  name: string;
  label: string;
  source: string;
}

/** One category as the settings list and its drawer show it. */
export interface CategoryRow {
  id: string;
  name: string;
  active: boolean;
  assets: number | null;
  fields: readonly CategoryField[];
}

interface ShownWhen {
  field: string;
  values: readonly string[];
}

/** A field of a record type, as `recordTypes` describes it. */
export interface DescribedField {
  name: string;
  label: string;
  shownWhen: ShownWhen | null;
}

/** The asset fields shown only while the category is this one. */
export function fieldsForCategory(
  fields: readonly DescribedField[],
  categoryId: string,
): CategoryField[] {
  return fields.flatMap((field) => {
    const shown = field.shownWhen;
    if (shown?.field !== "category" || !shown.values.includes(categoryId)) return [];
    return [
      {
        name: field.name,
        label: field.label,
        source: field.name.startsWith("custom.")
          ? t("settings.inventory.source.custom")
          : t("settings.inventory.source.module"),
      },
    ];
  });
}

/** The row's second line: the category's own fields, or none. */
export function fieldSubtitle(labels: readonly string[]): string {
  return labels.length === 0
    ? t("settings.inventory.fields.none")
    : t("settings.inventory.fields", { fields: labels.join(", ") });
}

/** "1 asset" or "12 assets". */
export function assetCountText(count: number): string {
  return count === 1
    ? t("settings.inventory.assets.one")
    : t("settings.inventory.assets", { count: String(count) });
}

/** The drawer's second line. A count the caller may not see is left out. */
export function drawerSubtitle(assets: number | null): string {
  if (assets === null) return t("settings.inventory.drawer");
  return t("settings.inventory.drawer.counted", { assets: assetCountText(assets) });
}

interface ListedCategory {
  id: string;
  title: string;
  valuesJson: unknown;
}

/** Categories in list order, each with the asset fields it shows. */
export function categoryRows(
  records: readonly ListedCategory[],
  assetFields: readonly DescribedField[],
): CategoryRow[] {
  return records.map((record) => {
    const values = recordValues(record.valuesJson);
    const fields = fieldsForCategory(assetFields, record.id);
    return {
      id: record.id,
      name: typeof values.name === "string" ? values.name : record.title,
      active: values.active === true,
      assets: typeof values.assets === "number" ? values.assets : null,
      fields,
    };
  });
}

/** The asset record type's fields; none when the type is not in the list. */
export function assetFieldsOf(
  types: readonly { recordType: string; fields: readonly DescribedField[] }[] | null | undefined,
): readonly DescribedField[] {
  return types?.find((type) => type.recordType === "inventory.Asset")?.fields ?? [];
}

function recordValues(valuesJson: unknown): Record<string, unknown> {
  if (typeof valuesJson !== "object" || valuesJson === null || Array.isArray(valuesJson)) return {};
  return Object.fromEntries(Object.entries(valuesJson));
}
