import { Export } from "@phosphor-icons/react";
import { useState } from "react";

import { t } from "../../copy";
import { Button, Drawer, DrawerHeader, SheetClose, Skeleton } from "../../ui";
import { downloadExport } from "./downloadExport";
import { ExportDetails } from "./ExportDetails";
import { ExportQuestions } from "./ExportQuestions";
import {
  type ExportChoice,
  exportSelectionOf,
  type RecordExportFormat,
  type RecordsToExport,
} from "./exportSelection";
import { recordCountText, type RecordWords } from "./exportText";
import { useExportPreview } from "./useExportPreview";

type Props = {
  /** The formats to choose from, at least one. */
  formats: readonly RecordExportFormat[];
  /** Null while they are read. */
  records: RecordsToExport | null;
  words: RecordWords;
  onClose: () => void;
};

/** Picks a format for some records, shows what its file will hold and downloads it. */
export function ExportPanel({ formats, records, words, onClose }: Props) {
  const [formatName, setFormatName] = useState(formats[0]!.name);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState(NOTHING_CHOSEN);
  const [downloading, setDownloading] = useState(false);
  const format = formats.find(({ name }) => name === formatName) ?? formats[0]!;
  const selection = records && exportSelectionOf({ format, records, answers, choice });
  const { preview, loading, failure, retry } = useExportPreview(selection);
  const blocked = preview?.problems.some(({ blocks }) => blocks) ?? true;
  const ready = !loading && !failure && !blocked && preview!.recordCount > 0;

  const download = async () => {
    if (!selection || !preview) return;
    setDownloading(true);
    const missing = await downloadExport("/api/record-exports", {
      format: selection.format,
      inputsJson: selection.inputsJson,
      includeExported: selection.includeExported,
      // The previewed ones: the list may match others by now, and nobody has seen those.
      recordIds: preview.recordIds,
    });
    setDownloading(false);
    if (missing !== null) onClose();
  };

  return (
    <Drawer busy={downloading} onClose={onClose}>
      <DrawerHeader
        icon={<Export className="size-5" />}
        title={t("exports.title", { records: words.other })}
        busy={downloading}
      />
      <div className="subtle-scrollbar flex flex-1 flex-col gap-7 overflow-y-auto px-6 py-6">
        <ExportQuestions
          formats={formats}
          format={format}
          answers={answers}
          disabled={downloading}
          onFormatChange={(name) => {
            setFormatName(name);
            // What was exported before, and what is wrong, differs between formats.
            setChoice(NOTHING_CHOSEN);
          }}
          onAnswer={(name, value) => setAnswers((current) => ({ ...current, [name]: value }))}
        />
        {records && !selection ? (
          <p className="text-sm text-muted-foreground">{t("exports.dateFirst")}</p>
        ) : failure ? (
          <div role="alert" className="flex flex-col items-start gap-3 text-sm">
            {failure}
            <Button variant="outline" size="sm" onClick={retry}>
              {t("drawer.retry")}
            </Button>
          </div>
        ) : preview ? (
          <ExportDetails
            preview={preview}
            note={format.note}
            words={words}
            choice={choice}
            busy={loading || downloading}
            onChoice={setChoice}
          />
        ) : (
          <Skeleton className="h-40 w-full shrink-0" />
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3">
        <p role="status" className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {preview &&
            !failure &&
            t("exports.contents", {
              records: recordCountText(preview.recordCount, words),
              summary: format.summary,
            })}
        </p>
        <div className="ml-auto flex gap-3">
          <SheetClose render={<Button type="button" variant="outline" disabled={downloading} />}>
            {t("drawer.cancel")}
          </SheetClose>
          <Button disabled={!ready || downloading} onClick={() => void download()}>
            {t(downloading ? "exports.downloading" : "exports.download")}
          </Button>
        </div>
      </footer>
    </Drawer>
  );
}

const NOTHING_CHOSEN: ExportChoice = { includeExported: false, leaveOutRecordIds: [] };
