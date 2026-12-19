import type { LabelsQuery } from "./__generated__/graphql";

/** The address a label's QR code opens: the asset's page on this Broccoli. */
export function assetAddress(origin: string, id: string): string {
  return `${origin}/inventory/assets/${id}`;
}

/** The ids in a labels address, in order, without empties or repeats. */
export function assetIds(param: string): string[] {
  return [...new Set(param.split(",").filter((id) => id.length > 0))];
}

export interface AssetLabel {
  id: string;
  tag: string;
  model: string;
  address: string;
}

/** One row `recordsByIds` returned, enough to print its label. */
type LabelRow = LabelsQuery["recordsByIds"][number];

/** Labels for `ids`, in that order, skipping a row the read did not return. */
export function assetLabels(
  rows: readonly LabelRow[],
  ids: readonly string[],
  origin: string,
): AssetLabel[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const values = fieldsOf(row.valuesJson);
    const tag = textOf(values.tag);
    return [
      {
        id,
        tag,
        model: modelName(row.title, tag, values.model),
        address: assetAddress(origin, id),
      },
    ];
  });
}

/**
 * The model name on a label. A link comes back as an id, with no title, so the name is the
 * asset title without the " · " + tag suffix `titleSql` stores.
 */
function modelName(title: string, tag: string, model: unknown): string {
  const linked = linkTitle(model);
  if (linked) return linked;
  const suffix = ` · ${tag}`;
  return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title;
}

function fieldsOf(values: unknown): { tag?: unknown; model?: unknown } {
  if (typeof values !== "object" || values === null) return {};
  return { tag: readField(values, "tag"), model: readField(values, "model") };
}

function readField(record: object, key: string): unknown {
  return Object.hasOwn(record, key) ? Reflect.get(record, key) : undefined;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function linkTitle(model: unknown): string | null {
  if (model === null || typeof model !== "object" || !("title" in model)) return null;
  const title = model.title;
  return typeof title === "string" && title !== "" ? title : null;
}
