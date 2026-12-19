import type { ImportFile } from "./recordImportApi";

type Suggestion = Pick<ImportFile, "mapping" | "mappedBy">;

/** The match note's key: a column keeps its suggestion, the person changed it, or nothing matched. */
export function matchOf(file: Suggestion, field: string | null, column: number) {
  const suggested = Object.entries(file.mapping).find(([, index]) => index === column)?.[0] ?? null;
  if (field !== suggested) return "records.import.columns.chosen" as const;
  if (field === null) return "records.import.columns.none" as const;
  return file.mappedBy === "MAPPED_BY_AI"
    ? ("records.import.columns.byAi" as const)
    : ("records.import.columns.byName" as const);
}
