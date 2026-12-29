import { Check, CheckSquare } from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { SECTION_LABEL } from "@getbroccoli/web-sdk/tasks";
import { Button, SheetTitle, StatusPill } from "@getbroccoli/web-sdk/ui";

import type { TaskPanelQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { formatTaskDay, outcomeTone, type TaskRow } from "../taskText";
import { PanelCloseButton } from "./PanelCloseButton";
import { TasksCrumb } from "./TasksCrumb";
import { decisionSentText } from "./taskDetailsText";

type Props = {
  task: NonNullable<TaskPanelQuery["task"]>;
  /** The approval to decide next. */
  next: TaskRow;
  onClose: () => void;
};

/** An item approval just sent: what was decided, and the next request to decide. */
export function TaskDecided({ task, next, onClose }: Props) {
  const navigate = useNavigate();
  const items = task.approval?.items ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-4 border-b border-border px-6 py-5">
        <div className="min-w-0 flex-1">
          <TasksCrumb />
          <SheetTitle className="text-lg">{task.title}</SheetTitle>
        </div>
        <PanelCloseButton />
      </header>
      <div className="subtle-scrollbar flex-1 overflow-y-auto px-4 py-8">
        <div className="mx-auto flex max-w-[35rem] flex-col gap-5">
          <p
            role="status"
            className="flex items-center gap-2.5 rounded-xl border border-green-200 bg-green-100 px-4 py-3 text-sm text-green-900"
          >
            <Check aria-hidden className="size-4 shrink-0" />
            {decisionSentText(task.askedBy?.firstName ?? null, items)}
          </p>
          <ul className="rounded-xl border border-border">
            {items.map(({ position, readable, title, code }) => (
              <li
                key={position}
                className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-sm last:border-b-0"
              >
                <span className="min-w-0 font-medium break-words">
                  {readable
                    ? title || t("tasks.decision.item", { position: String(position) })
                    : t("tasks.decision.unreadableItem")}
                </span>
                {code && (
                  <StatusPill tone={outcomeTone(code)}>
                    {t(
                      code === "approved"
                        ? "tasks.approval.itemApproved"
                        : "tasks.approval.itemRejected",
                    )}
                  </StatusPill>
                )}
              </li>
            ))}
          </ul>
          <section className="flex flex-col gap-2">
            <h3 className={SECTION_LABEL}>{t("tasks.approval.next")}</h3>
            <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <CheckSquare aria-hidden size={16} />
              </span>
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words">{next.title}</p>
                {next.dueDate && (
                  <p className="text-[13px] text-muted-foreground">
                    {t("tasks.panel.due", { date: formatTaskDay(next.dueDate) })}
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
      <footer className="flex justify-end gap-2 border-t border-border px-4 py-3 md:px-6 md:py-4">
        <Button variant="ghost" onClick={onClose}>
          {t("tasks.panel.close")}
        </Button>
        <Button
          onClick={() => void navigate({ to: "/tasks/$taskId", params: { taskId: next.id } })}
        >
          {t("tasks.approval.next")}
        </Button>
      </footer>
    </div>
  );
}
