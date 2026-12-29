import { Link, useNavigate } from "@tanstack/react-router";
import { dateTimeText } from "@getbroccoli/web-sdk/format";
import { Markdown } from "@getbroccoli/web-sdk/markdown";
import { ReadOnlyRecordAttachments } from "@getbroccoli/web-sdk/records";
import { SECTION_LABEL } from "@getbroccoli/web-sdk/tasks";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { TaskPanelQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { formatTaskDay, personName, taskOutcome } from "../taskText";
import { TaskApprovalDecision } from "./TaskApprovalDecision";
import { TaskApprovalItems } from "./TaskApprovalItems";

type Props = {
  /** A task with an approval, so its panel shows the record it decides. */
  task: NonNullable<TaskPanelQuery["task"]>;
  /** Adds the next page of the record's attachments to the panel. */
  onLoadMoreAttachments: () => void;
};

/**
 * A built-in approval above its decision controls: who asked and when, how it was decided, then the
 * record as this reader may see it, which is only the request's own words when they may not.
 */
export function TaskApprovalDetails({ task, onLoadMoreAttachments }: Props) {
  const navigate = useNavigate();
  const approval = task.approval;
  const attachments = approval?.attachments?.attachments;
  const outcome = taskOutcome(task);
  const openPage = approval?.openPage;
  const replaced = task.status === "CANCELLED" && task.cancelReason === REPLACED_REASON;
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-0.5 text-sm">
        <p>
          {task.askedBy
            ? t("tasks.approval.askedBy", {
                name: personName(task.askedBy),
                date: dateTimeText(task.createdAt),
              })
            : t("tasks.approval.askedOn", { date: dateTimeText(task.createdAt) })}
        </p>
        {outcome && <TaskApprovalDecision outcome={outcome} />}
        {replaced && (
          <p className="text-muted-foreground">
            {t("tasks.approval.replaced")}{" "}
            <Link to="/tasks" className="font-medium text-foreground hover:underline">
              {t("tasks.approval.openTasks")}
            </Link>
          </p>
        )}
        {approval?.items && <TaskApprovalItems items={approval.items} />}
      </header>
      {approval?.descriptionMarkdown && (
        <Markdown
          text={approval.descriptionMarkdown}
          attachments={(attachments?.edges ?? []).map(({ node }) => node)}
        />
      )}
      <section className="flex flex-col gap-3">
        <h3 className={SECTION_LABEL}>{t("tasks.approval.request")}</h3>
        <p className="text-[15px] leading-relaxed whitespace-pre-line">
          {task.description ?? t("tasks.panel.noDescription")}
        </p>
        {task.dueDate && (
          <p className="text-sm text-muted-foreground">
            {t("tasks.panel.due", { date: formatTaskDay(task.dueDate) })}
          </p>
        )}
      </section>
      {attachments && (
        <ReadOnlyRecordAttachments
          files={attachments.edges.map(({ node }) => node)}
          recordType={approval?.recordType ?? undefined}
          recordId={approval?.recordId ?? undefined}
          hasNextPage={attachments.pageInfo.hasNextPage}
          onLoadMore={onLoadMoreAttachments}
        />
      )}
      {openPage && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => void navigate({ href: openPage.path })}
        >
          {openPage.label}
        </Button>
      )}
    </section>
  );
}

/** The cancel reason core gives a task whose request a newer one replaced. */
const REPLACED_REASON = "Replaced by a newer request";
