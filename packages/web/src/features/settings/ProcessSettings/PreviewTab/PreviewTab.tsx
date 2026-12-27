import { calendarDayOf } from "@getbroccoli/web-sdk/format";
import { Notice, Skeleton } from "@getbroccoli/web-sdk/ui";

import { useEmployeeNames } from "@/features/employees";
import { t } from "@/i18n";

import { type DraftView, filledTokens, problemLines } from "../definition";
import { answerWith, editedCaseOf, sampleCaseOf, type SampleEdits } from "../sampleCase";
import { PreviewResult } from "./PreviewResult";
import { SampleFields } from "./SampleFields";
import { usePreview } from "./usePreview";

type Props = {
  view: DraftView;
  edits: SampleEdits;
  onEdit: (edits: SampleEdits) => void;
};

/** The draft played through a made-up case: who would get what, when and why. */
export function PreviewTab({ view, edits, onEdit }: Props) {
  const sample = editedCaseOf(sampleCaseOf(view, calendarDayOf(new Date())), edits);
  const { result, failed } = usePreview(view.definition, sample);
  const filledView = { ...view, tokens: filledTokens(view.tokens, sample) };
  const nameOf = useEmployeeNames(
    [...new Set(view.definition.roles.map(({ employeeId }) => employeeId))].filter(Boolean),
  );
  const problems = problemLines(result?.problems ?? [], view);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <SampleFields view={view} sample={sample} edits={edits} nameOf={nameOf} onEdit={onEdit} />
      <section aria-live="polite" className="flex min-w-0 flex-col gap-4">
        <Notice>{t("processPreview.note")}</Notice>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("processPreview.failed")}
          </p>
        )}
        {!failed && !result && <Skeleton className="h-[240px] rounded-xl" />}
        {!failed && problems.length > 0 && (
          <div className="flex flex-col gap-2 text-sm">
            <p>{t("processPreview.blocked")}</p>
            <ul className="list-disc pl-5">
              {problems.map(({ text }) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        )}
        {!failed && result?.preview && (
          <PreviewResult
            preview={result.preview}
            context={{ view: filledView, nameOf, firstName: sample.firstName }}
            onAnswer={(task, answer) =>
              onEdit({ ...edits, answers: answerWith(sample.answers, task, answer) })
            }
          />
        )}
      </section>
    </div>
  );
}
