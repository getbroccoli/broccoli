import { Link } from "@tanstack/react-router";

import { t } from "@/i18n";

export type BulkApprovalResult = {
  approved: number;
  failed: { taskId: string; title: string; message: string }[];
};

/** What the last bulk action approved and any task that could not be decided. */
export function TaskBulkApprovalResult({ approved, failed }: BulkApprovalResult) {
  return (
    <section className="rounded-xl border border-border bg-card p-3 text-sm">
      <p className="font-medium" role="status">
        {failed.length === 0
          ? t("tasks.bulk.approved", { approved: String(approved) })
          : t("tasks.bulk.summary", { approved: String(approved), failed: String(failed.length) })}
      </p>
      {failed.length > 0 && (
        <ul className="mt-1 grid gap-1">
          {failed.map(({ taskId, title, message }) => (
            <li key={taskId} className="break-words">
              <Link to="/tasks/$taskId" params={{ taskId }} className="font-medium underline">
                {title}
              </Link>{" "}
              <span className="text-muted-foreground">{message}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
