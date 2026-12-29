import type { FilterField, FilterFieldOption, FilterKind } from "../filters";

type ListField = {
  name: string;
  label: string;
  kind: string;
  filterable?: boolean;
  options?: readonly FilterFieldOption[];
  to?: string | null;
};

const FILTER_KINDS: Partial<Record<ListField["kind"], FilterKind>> = {
  TEXT: "text",
  NUMBER: "number",
  DATE: "date",
  BOOLEAN: "boolean",
  CHOICE: "choice",
  PERSON: "person",
  LABELS: "labels",
  LINK: "link",
};

/** The bar's fields, each with the labels or records it picks: a gone one is no option, so not applied. */
export function recordFilterFields<F extends ListField>(
  fields: readonly F[],
  labels: readonly FilterFieldOption[],
  pickedRecordsOf: (field: F) => FilterFieldOption[],
): FilterField[] {
  return fields.flatMap((field) => {
    const { filterable, name, label, kind, options, to } = field;
    const filterKind = FILTER_KINDS[kind];
    if (!filterable || !filterKind) return [];
    if (kind === "LABELS") return [{ name, label, kind: filterKind, options: labels }];
    if (kind === "LINK") {
      return [{ name, label, kind: filterKind, to, options: pickedRecordsOf(field) }];
    }
    return [{ name, label, kind: filterKind, options }];
  });
}
