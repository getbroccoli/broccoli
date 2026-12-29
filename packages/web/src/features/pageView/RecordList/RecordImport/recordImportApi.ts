import { postJson } from "@/lib/postJson";

/** Per field name, the 0-based column that fills it. */
export type ImportMapping = Record<string, number>;

export type ImportProblem = {
  field: string | null;
  code:
    | "REQUIRED_VALUE_MISSING"
    | "UNKNOWN_OPTION"
    | "INVALID_NUMBER"
    | "INVALID_MONEY"
    | "INVALID_CURRENCY"
    | "INVALID_DATE"
    | "INVALID_FLAG"
    | "LINKED_RECORD_NOT_FOUND"
    | "LINKED_RECORD_AMBIGUOUS"
    | "PERSON_NOT_FOUND"
    | "RECORD_REFUSED"
    | "LINKED_RECORD_REFUSED"
    | "CUSTOM_FIELD_REFUSED";
  text: string;
};

/** One row of the sheet, numbered as the spreadsheet shows it, with what keeps it from being created. */
export type ImportRowReview = { row: number; problems: ImportProblem[] };

/** A record a link column names that nothing matches, which creating adds first, once. */
export type NewLinkedRecord = { field: string; title: string };

/** Every row's problems, and the linked records creating adds before the rows. */
export type ImportReview = { rows: ImportRowReview[]; newRecords: NewLinkedRecord[] };

/** A read file: its first sheet's columns and rows, the fields it may fill and the suggested mapping. */
export type ImportFile = {
  sheet: string | null;
  columns: { header: string; samples: string[] }[];
  rows: string[][];
  fields: string[];
  /** Each field's label, including a new linked record's columns, which the type lacks. */
  labels: Record<string, string>;
  mapping: ImportMapping;
  mappedBy: "MAPPED_BY_AI" | "MAPPED_BY_HEADER_NAMES";
};

export type ImportResult = { created: number; problems: ImportRowReview[] };

/** Why a step was refused: the file's own problem, the caller's rights, or anything else. */
export type ImportRefusal =
  | "unsupportedFile"
  | "empty"
  | "tooManyRows"
  | "tooManyColumns"
  | "tooLarge"
  | "fieldGone"
  | "forbidden"
  | "failed";

export type Answer<T> = { ok: true; value: T } | { ok: false; refusal: ImportRefusal };

const REFUSAL_BY_FIELD_CODE: Partial<Record<string, ImportRefusal>> = {
  unsupported_file: "unsupportedFile",
  empty: "empty",
  too_many_rows: "tooManyRows",
  too_many_columns: "tooManyColumns",
};

/** Reads `file`'s first sheet and suggests which column fills which field. */
export function readImportFile(recordType: string, file: File): Promise<Answer<ImportFile>> {
  return answerOf(
    fetch(`/api/record-imports/file?${new URLSearchParams({ recordType })}`, {
      method: "POST",
      body: file,
    }),
  );
}

/** Every row's problems under `mapping`, and the linked records creating adds first. */
export function reviewImport(
  recordType: string,
  mapping: ImportMapping,
  rows: string[][],
): Promise<Answer<ImportReview>> {
  return answerOf(postJson("/api/record-imports/review", { recordType, mapping, rows }));
}

/** Creates the rows without problems and answers how many were created and the rows left. */
export function createImport(
  recordType: string,
  mapping: ImportMapping,
  rows: string[][],
): Promise<Answer<ImportResult>> {
  return answerOf(postJson("/api/record-imports/create", { recordType, mapping, rows }));
}

async function answerOf<T>(request: Promise<Response>): Promise<Answer<T>> {
  try {
    const response = await request;
    if (response.ok) return { ok: true, value: (await response.json()) as T };
    return { ok: false, refusal: await refusalOf(response) };
  } catch {
    return { ok: false, refusal: "failed" };
  }
}

async function refusalOf(response: Response): Promise<ImportRefusal> {
  if (response.status === 413) return "tooLarge";
  if (response.status === 403) return "forbidden";
  const body = (await response.json().catch(() => null)) as {
    fieldErrors?: { field: string; code: string }[];
  } | null;
  const refused = body?.fieldErrors?.[0];
  if (refused?.field === "mapping") return "fieldGone";
  return REFUSAL_BY_FIELD_CODE[refused?.code ?? ""] ?? "failed";
}
