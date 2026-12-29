import { t } from "../../copy";
import { Button, Notice } from "../../ui";
import { emptyColumnsText, recordCountText, type RecordWords } from "./exportText";
import type { ExportPreview } from "./useExportPreview";

type Props = {
  preview: ExportPreview;
  words: RecordWords;
  disabled: boolean;
  onLeaveOut: (recordIds: readonly string[]) => void;
};

/** What stops the file from being made, or, when nothing does, what to check in it. */
export function ExportProblems({ preview, words, disabled, onLeaveOut }: Props) {
  const blocking = preview.problems.filter(({ blocks }) => blocks);
  if (blocking.length > 0) {
    return blocking.map(({ message, recordIds }, index) => (
      // Two problems may read the same, such as two claims with one title.
      <Notice key={index}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {message}
          {recordIds.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => onLeaveOut(recordIds)}
            >
              {t("exports.leaveOut", { records: recordCountText(recordIds.length, words) })}
            </Button>
          )}
        </div>
      </Notice>
    ));
  }
  if (preview.problems.length === 0 && preview.emptyColumns.length === 0) return null;
  return (
    <Notice>
      <div className="flex flex-col gap-1">
        {preview.emptyColumns.length > 0 && (
          <strong className="font-semibold">{emptyColumnsText(preview.emptyColumns)}</strong>
        )}
        {preview.problems.map(({ message }, index) => (
          <p key={index}>{message}</p>
        ))}
      </div>
    </Notice>
  );
}
