import { t } from "@/i18n";

export type SearchHintField = {
  name: string;
  label: string;
  searchable?: boolean;
};

/** The list of fields a record list searches, as the Filter pill's search entry names them. */
export function searchHintOf(
  fields: readonly SearchHintField[],
  titleField: string | undefined,
): string | undefined {
  const title = fields.find(({ name }) => name === titleField);
  if (!title) return undefined;
  const labels = [
    title.label,
    ...fields
      .filter(({ name, searchable }) => searchable && name !== title.name)
      .map(({ label }) => label.toLowerCase()),
  ];
  return t("processes.list.searchHint", { fields: joinLabels(labels) });
}

function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  if (labels.length === 2) return labels.join(", ");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}
