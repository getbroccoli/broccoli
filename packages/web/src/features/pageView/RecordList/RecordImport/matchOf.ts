import type { ImportFile } from "./recordImportApi";

type Suggestion = Pick<ImportFile, "mapping" | "mappedBy">;

/**
 * The match note's key: a column keeps its suggestion, the person changed it, or nothing matched.
 * A person column that kept its suggestion says how its cells find people.
 */
export function matchOf(file: Suggestion, field: string | null, column: number, kind?: string) {
  const suggested = Object.entries(file.mapping).find(([, index]) => index === column)?.[0] ?? null;
  if (field !== suggested) return "records.import.columns.chosen" as const;
  if (field === null) return "records.import.columns.none" as const;
  if (kind === "PERSON") return "records.import.columns.byEmail" as const;
  return file.mappedBy === "MAPPED_BY_AI"
    ? ("records.import.columns.byAi" as const)
    : ("records.import.columns.byName" as const);
}
