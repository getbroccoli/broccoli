import type { RecordExportFormatsQuery, RecordExportSelection } from "../../__generated__/graphql";

export type RecordExportFormat = RecordExportFormatsQuery["recordExportFormats"][number];

/** The records to export: their ids, or the conditions, search and order of the list that shows them. */
export type RecordsToExport = Pick<
  RecordExportSelection,
  "recordIds" | "filter" | "search" | "order"
>;

/** What the viewer chose about the records in one format. */
export type ExportChoice = { includeExported: boolean; leaveOutRecordIds: readonly string[] };

type Input = {
  format: RecordExportFormat;
  records: RecordsToExport;
  /** What the viewer answered so far, by input name, those of other formats included. */
  answers: Readonly<Record<string, string>>;
  choice: ExportChoice;
};

/** What the preview reads and the download posts, or null while the format waits for an answer. */
export function exportSelectionOf({
  format,
  records,
  answers,
  choice,
}: Input): RecordExportSelection | null {
  if (format.inputs.some(({ name }) => !answers[name])) return null;
  return {
    ...records,
    format: format.name,
    inputsJson: Object.fromEntries(format.inputs.map(({ name }) => [name, answers[name]])),
    includeExported: choice.includeExported,
    leaveOutRecordIds: [...choice.leaveOutRecordIds],
  };
}
