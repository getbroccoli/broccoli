import { StatusPill } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type Preview, type PreviewContext, type PreviewTask, whoWords } from "./previewWords";

type Props = {
  approval: NonNullable<Preview["approval"]>;
  tasks: readonly PreviewTask[];
  context: PreviewContext;
};

/** Where the approval stands, why, and who still has to act. */
export function ApprovalResult({ approval, tasks, context }: Props) {
  const { status } = approval;
  const deciders = context.view.definition.approval?.steps ?? [];
  const open = tasks.filter(({ stepKey, doneOn }) => !doneOn && deciders.includes(stepKey));
  return (
    <section className="flex flex-col gap-1 rounded-xl border border-border p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        {t("processPreview.approval")}
        <StatusPill tone={TONES[status]}>{t(`processPreview.approval.${status}`)}</StatusPill>
      </h3>
      <p className="text-muted-foreground">
        {t(`processPreview.approval.why.${status}`, {
          approved: String(approval.approved),
          rejected: String(approval.rejected),
          open: String(approval.open),
          needed: String(approval.needed),
        })}
      </p>
      {status === "PENDING" && open.length > 0 && (
        <p>
          {t("processPreview.approval.stillToAct", {
            people: [...new Set(open.map((task) => whoWords(task, context)))].join(", "),
          })}
        </p>
      )}
    </section>
  );
}

const TONES = { PENDING: "PENDING", APPROVED: "POSITIVE", REJECTED: "NEGATIVE" } as const;
