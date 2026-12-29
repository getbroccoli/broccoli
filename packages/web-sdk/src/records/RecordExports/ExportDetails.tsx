import { Info } from "@phosphor-icons/react";
import { useId } from "react";

import { t } from "../../copy";
import { Link } from "../../router";
import { Checkbox, cn } from "../../ui";
import { ExportPreviewTable } from "./ExportPreviewTable";
import { ExportProblems } from "./ExportProblems";
import type { ExportChoice } from "./exportSelection";
import { recordCountText, type RecordWords } from "./exportText";
import type { ExportPreview } from "./useExportPreview";

type Props = {
  preview: ExportPreview;
  /** What the format says before a download. */
  note: string | null;
  words: RecordWords;
  choice: ExportChoice;
  /** The preview is an older one, or its file is on its way. */
  busy: boolean;
  onChoice: (choice: ExportChoice) => void;
};

/** What a file will hold: its facts, what is wrong with it and its first rows. */
export function ExportDetails({ preview, note, words, choice, busy, onChoice }: Props) {
  return (
    <div aria-busy={busy} className={cn("flex flex-col gap-7", busy && "opacity-60")}>
      {preview.facts.map((fact) => (
        <ExportFact key={fact.label} fact={fact} />
      ))}
      {preview.exportedCount > 0 && (
        <LeaveOutExported
          count={preview.exportedCount}
          words={words}
          checked={!choice.includeExported}
          disabled={busy}
          onChange={(leaveOut) => onChoice({ ...choice, includeExported: !leaveOut })}
        />
      )}
      <ExportProblems
        preview={preview}
        words={words}
        disabled={busy}
        onLeaveOut={(ids) =>
          onChoice({ ...choice, leaveOutRecordIds: [...choice.leaveOutRecordIds, ...ids] })
        }
      />
      <ExportPreviewTable preview={preview} />
      {note && (
        <p className="flex gap-2.5 rounded-xl border border-green-200 bg-green-100 px-4 py-3 text-sm text-green-900">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          {note}
        </p>
      )}
    </div>
  );
}

function ExportFact({ fact }: { fact: ExportPreview["facts"][number] }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="font-medium">{fact.label}</p>
      <p>
        {fact.text}
        {fact.link && (
          <Link to={fact.link.to} className="ml-3 font-medium underline underline-offset-2">
            {fact.link.label}
          </Link>
        )}
      </p>
    </div>
  );
}

type LeaveOutExportedProps = {
  count: number;
  words: RecordWords;
  checked: boolean;
  disabled: boolean;
  onChange: (leaveOut: boolean) => void;
};

function LeaveOutExported({ count, words, checked, disabled, onChange }: LeaveOutExportedProps) {
  const id = useId();
  return (
    <div className="flex gap-2.5 text-sm">
      <Checkbox
        id={id}
        className="mt-0.5"
        aria-describedby={`${id}-hint`}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id}>
          {t("exports.leaveOutExported", { records: recordCountText(count, words) })}
        </label>
        <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
          {t(count === 1 ? "exports.exportedBeforeOne" : "exports.exportedBefore")}
        </p>
      </div>
    </div>
  );
}
