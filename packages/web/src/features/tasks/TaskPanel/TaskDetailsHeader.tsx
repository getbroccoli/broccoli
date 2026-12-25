import { CheckSquare, DotsThree } from "@phosphor-icons/react";
import { Avatar } from "@getbroccoli/web-sdk/people";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  SheetTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { TaskStatus } from "../TaskStatus";
import { personName, taskOutcome, type TaskRow } from "../taskText";
import type { useTaskActions } from "../useTaskActions";
import { PanelCloseButton } from "./PanelCloseButton";
import { TaskDecideControls } from "./TaskDecideControls";
import { TasksCrumb } from "./TasksCrumb";
import { resultLine } from "./taskDetailsText";

type Props = {
  task: TaskRow;
  hasApproval: boolean;
  /** How many items an item approval asks about, and who asked; its details are folded away. */
  itemLine: string | null;
  canFinish: boolean;
  canDelete: boolean;
  chosenCode: string | null;
  setChosenCode: (code: string) => void;
  actions: ReturnType<typeof useTaskActions>;
  onDeleteClick: () => void;
};

/** The task panel's header: its title, status, what acting does and its more menu. */
export function TaskDetailsHeader({
  task,
  hasApproval,
  itemLine,
  canFinish,
  canDelete,
  chosenCode,
  setChosenCode,
  actions,
  onDeleteClick,
}: Props) {
  // The item line already names who asked, so it is not said twice.
  const askedByLine = itemLine !== null && task.subject?.id === task.askedBy?.id;
  return (
    <header className="flex flex-wrap items-center gap-4 border-b border-border px-6 py-5">
      {task.askedBy ? (
        <Avatar
          url={task.askedBy.avatarUrl}
          firstName={task.askedBy.firstName}
          lastName={task.askedBy.lastName}
          className="size-10"
        />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <CheckSquare size={20} aria-hidden />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <TasksCrumb />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <SheetTitle className="text-lg">{task.title}</SheetTitle>
          <TaskStatus task={task} />
        </div>
        {task.subject && !askedByLine && (
          <p className="truncate text-[13px] text-muted-foreground">
            {t("tasks.panel.about", { name: personName(task.subject) })}
          </p>
        )}
        {itemLine && <p className="text-[13px] text-muted-foreground">{itemLine}</p>}
        {/* Clamped so a long comment never pushes the body away; history keeps it whole. */}
        {task.result && !hasApproval && (
          <p className="line-clamp-2 text-[13px] break-words">
            {resultLine(task, taskOutcome(task))}
          </p>
        )}
      </div>
      {canFinish && (
        // On a phone the buttons go under the title, which they would squeeze.
        <div className="contents max-md:order-last max-md:flex max-md:w-full max-md:flex-wrap max-md:gap-2 max-md:empty:hidden">
          <TaskDecideControls
            task={task}
            chosenCode={chosenCode}
            setChosenCode={setChosenCode}
            actions={actions}
          />
        </div>
      )}
      {canDelete && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon" aria-label={t("tasks.more")} />}
          >
            <DotsThree weight="bold" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onDeleteClick}>{t("tasks.delete")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <PanelCloseButton />
    </header>
  );
}
