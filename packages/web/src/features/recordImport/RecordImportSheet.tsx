import { UploadSimple } from "@phosphor-icons/react";
import { Button, Drawer, DrawerHeader } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { countText } from "./countText";
import { ImportColumnsStep } from "./ImportColumnsStep";
import { ImportFileStep } from "./ImportFileStep";
import { ImportReviewStep } from "./ImportReviewStep";
import { type ImportStep, useRecordImport } from "./useRecordImport";

/** What the sheet needs of the list's record type. */
export type ImportedType = {
  recordType: string;
  label: string;
  labelPlural: string;
  fields: readonly { name: string; label: string; kind?: string }[];
};

type Props = {
  type: ImportedType;
  /** Hears how many records the import created; 0 when it was closed before. */
  onClose: (created: number) => void;
};

const STEPS: readonly ImportStep[] = ["file", "columns", "review"];

/**
 * Imports a spreadsheet into a record list in three steps: the file, which column fills which
 * field, and every row with its problems, approving to create the ready rows.
 */
export function RecordImportSheet({ type, onClose }: Props) {
  const names = { label: type.label.toLowerCase(), labelPlural: type.labelPlural.toLowerCase() };
  const flow = useRecordImport(type.recordType, names, onClose);
  const close = () => onClose(flow.created ?? 0);
  const { step, read, busy } = flow;
  const fields = (read?.file.fields ?? []).map(
    (name) =>
      type.fields.find((field) => field.name === name) ?? {
        name,
        label: read?.file.labels[name] ?? name,
      },
  );
  const ready = flow.reviews.filter(({ problems }) => problems.length === 0).length;
  return (
    <Drawer busy={Boolean(busy)} className="max-w-[60rem]" onClose={close}>
      <DrawerHeader
        busy={Boolean(busy)}
        icon={<UploadSimple size={20} />}
        title={t("records.import.title", names)}
        subtitle={
          read &&
          (read.file.sheet
            ? countText(read.file.rows.length, "records.import.fileSheetLine", {
                name: read.name,
                sheet: read.file.sheet,
              })
            : countText(read.file.rows.length, "records.import.fileLine", { name: read.name }))
        }
      />
      <div className="subtle-scrollbar flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        <ol aria-label={t("records.import.steps")} className="flex gap-6 border-b border-border">
          {STEPS.map((each, index) => (
            <li
              key={each}
              aria-current={each === step ? "step" : undefined}
              className={`-mb-px border-b-2 pb-2 text-sm font-medium ${each === step ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`}
            >
              {index + 1} {t(`records.import.step.${each}` as const)}
            </li>
          ))}
        </ol>
        {flow.error && (
          <p role="alert" className="text-sm text-destructive">
            {flow.error}
          </p>
        )}
        {step === "file" && (
          <ImportFileStep
            label={names.label}
            busy={busy}
            onChoose={(file) => void flow.choose(file)}
          />
        )}
        {step === "columns" && read && (
          <ImportColumnsStep
            file={read.file}
            mapping={flow.mapping}
            fields={fields}
            label={type.label}
            onMap={flow.mapColumn}
          />
        )}
        {step === "review" && read && (
          <ImportReviewStep
            file={read.file}
            mapping={flow.mapping}
            reviews={flow.reviews}
            newRecords={flow.newRecords}
            fields={fields}
            created={flow.created}
          />
        )}
      </div>
      {step !== "file" && (
        <footer className="flex items-center gap-2 border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
          <p className="mr-auto text-[13px] text-muted-foreground" role="status">
            {busy ??
              (step === "review" && flow.created === null
                ? t("records.import.footer", {
                    ready: String(ready),
                    skipped: String(flow.reviews.length - ready),
                  })
                : step === "columns" && Object.keys(flow.mapping).length === 0
                  ? t("records.import.columns.chooseOne")
                  : "")}
          </p>
          {flow.created === null ? (
            <>
              <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={flow.back}>
                {t("records.import.back")}
              </Button>
              {step === "columns" ? (
                <Button
                  type="button"
                  disabled={Boolean(busy) || Object.keys(flow.mapping).length === 0}
                  onClick={() => void flow.review()}
                >
                  {t("records.import.next")}
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={Boolean(busy) || ready === 0}
                  onClick={() => void flow.create()}
                >
                  {countText(ready, "records.import.create", names)}
                </Button>
              )}
            </>
          ) : (
            <Button type="button" onClick={close}>
              {t("records.import.done")}
            </Button>
          )}
        </footer>
      )}
    </Drawer>
  );
}
