import { useQuery } from "@apollo/client/react";
import { useEffect, useState } from "react";
import { CaretRight, Check, CheckSquare, WarningCircle } from "@phosphor-icons/react";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { clearTaskDecisionDraft, taskDecisionDraftKey } from "@getbroccoli/web-sdk/tasks";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button, cn, DataTable, type DataTableColumn, TableState } from "@getbroccoli/web-sdk/ui";

import { MyTasksDocument, type MyTasksQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TaskAction } from "./TaskAction";
import { MAX_TASKS_PER_APPROVAL, TaskBulkApproveBar } from "./TaskBulkApproveBar";
import { TaskBulkApprovalResult, type BulkApprovalResult } from "./TaskBulkApprovalResult";
import { OutcomeDot } from "./OutcomeDot";
import { useApproveTasks } from "./useApproveTasks";
import {
  dueText,
  isLate,
  isOpen,
  needsYou,
  outcomeTone,
  taskFact,
  taskOutcome,
  taskSource,
  taskTypeLabel,
  type TaskRow,
} from "./taskText";

type Group = keyof Omit<MyTasksQuery["myTasks"], "__typename">;
type RowTask = TaskRow & { approval?: { __typename?: "TaskApproval" } | null };
type Row = { group: Group; task: RowTask };

const GROUPS: Group[] = ["needsYou", "waitingOnOthers", "resolvedRecently"];

/**
 * My tasks: the open ones in one table grouped by where the ball is, each row opening its task, or a
 * line saying none is open; the completed ones wait folded under it.
 */
export function MyTasks() {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const viewerId = me.employee?.id ?? null;
  const navigate = useNavigate();
  const [completedShown, setCompletedShown] = useState(false);
  const [folded, setFolded] = useState<ReadonlySet<Group>>(new Set());
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkResult, setBulkResult] = useState<BulkApprovalResult | null>(null);
  const { data, error, loading, refetch } = useQuery(MyTasksDocument, {});
  const { approve, isPending: approving } = useApproveTasks(me.id);
  // A task closed elsewhere leaves no draft of the person's behind.
  const resolved = data?.myTasks.resolvedRecently;
  useEffect(() => {
    for (const { id } of resolved ?? []) {
      clearTaskDecisionDraft(taskDecisionDraftKey({ userId: me.id, taskId: id }));
    }
  }, [resolved, me.id]);
  const today = companyToday();
  const rows =
    data && GROUPS.flatMap((group) => data.myTasks[group].map((task) => ({ group, task })));
  const canBulkApprove = (task: RowTask) =>
    needsYou(task, viewerId) && task.resultForm !== null && task.approval != null;
  const selectableIds = new Set(
    (rows ?? []).flatMap(({ group, task }) =>
      group !== "resolvedRecently" && canBulkApprove(task) ? [task.id] : [],
    ),
  );
  const visibleSelected = new Set([...selectedIds].filter((id) => selectableIds.has(id)));
  const approveSelected = async () => {
    if (visibleSelected.size > MAX_TASKS_PER_APPROVAL) return;
    const titles = new Map(
      (rows ?? []).flatMap(({ task }) =>
        visibleSelected.has(task.id) ? [[task.id, task.title] as const] : [],
      ),
    );
    setBulkResult(null);
    const result = await approve([...visibleSelected]);
    if (!result) return;
    setBulkResult({
      approved: result.decidedIds.length,
      failed: result.failed.map((failure) => ({
        ...failure,
        title: titles.get(failure.taskId) ?? t("tasks.column.task"),
      })),
    });
    setSelectedIds(new Set(result.failed.map(({ taskId }) => taskId)));
  };

  const columns: DataTableColumn<Row>[] = [
    {
      id: "task",
      header: t("tasks.column.task"),
      className: "min-w-[50vw] sm:min-w-72",
      cell: ({ task }) => {
        const outcome = taskOutcome(task);
        return (
          <div className="flex items-center gap-3 py-0.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground/75">
              <CheckSquare size={16} aria-hidden />
            </span>
            <div className="grid min-w-0 gap-0.5">
              <Link
                to="/tasks/$taskId"
                params={{ taskId: task.id }}
                className={cn(
                  "truncate text-[13.5px] font-medium hover:underline",
                  !isOpen(task) && "text-muted-foreground",
                )}
              >
                {task.title}
              </Link>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                {outcome && <OutcomeDot tone={outcomeTone(outcome.code)} />}
                <span className="truncate">{taskFact(task, viewerId)}</span>
              </span>
            </div>
          </div>
        );
      },
    },
    {
      id: "type",
      header: t("tasks.column.type"),
      cell: ({ task }) => taskTypeLabel(task),
    },
    {
      id: "from",
      header: t("tasks.column.from"),
      cell: ({ task }) => (
        <span className="flex items-center gap-2">
          {task.askedBy && (
            <Avatar
              url={task.askedBy.avatarUrl}
              firstName={task.askedBy.firstName}
              lastName={task.askedBy.lastName}
              className="size-6"
            />
          )}
          <span className="truncate">{taskSource(task, viewerId)}</span>
        </span>
      ),
    },
    {
      id: "due",
      header: t("tasks.column.due"),
      cell: ({ task }) =>
        task.dueDate && (
          <span
            className={cn(
              "tabular-nums",
              isLate(task, today) ? "font-medium text-amber-700" : "text-muted-foreground",
            )}
          >
            {dueText(task, today)}
          </span>
        ),
    },
    {
      id: "act",
      header: "",
      className: "w-28 text-right",
      cell: ({ task }) => needsYou(task, viewerId) && <TaskAction task={task} />,
    },
  ];

  // A group shows only when it holds a task.
  const groupsOf = (shown: Row[]) =>
    GROUPS.flatMap((group) => {
      const inGroup = shown.filter((row) => row.group === group);
      if (inGroup.length === 0) return [];
      return {
        id: group,
        label: t(`tasks.group.${group}`),
        count: inGroup.length,
        rows: inGroup,
        isCollapsed: folded.has(group),
        onToggle: () => {
          const next = new Set(folded);
          if (!next.delete(group)) next.add(group);
          setFolded(next);
        },
      };
    });

  const bulkSelection = {
    selectedIds: visibleSelected,
    onChange: setSelectedIds,
    rowLabel: ({ task }: Row) => task.title,
    canSelect: ({ task }: Row) => canBulkApprove(task),
    disabled: approving,
  };
  // Grouped, unless it shows the completed ones under their own fold.
  const table = (shown: Row[] | undefined, grouped = true) => (
    <DataTable
      tableId={grouped ? "my-tasks" : "my-completed-tasks"}
      columns={columns}
      rows={shown}
      getRowId={({ task }) => task.id}
      groups={shown && grouped ? groupsOf(shown) : undefined}
      sort={NO_SORT}
      onSortChange={() => {}}
      isLoading={loading && Boolean(data)}
      onRowClick={({ task }) =>
        void navigate({ to: "/tasks/$taskId", params: { taskId: task.id } })
      }
      selection={grouped ? bulkSelection : undefined}
      bulkBar={
        grouped ? (
          <TaskBulkApproveBar
            count={visibleSelected.size}
            approving={approving}
            onApprove={() => void approveSelected()}
            onClear={() => setSelectedIds(new Set())}
          />
        ) : undefined
      }
      emptyState={null}
      notice={
        error && !data ? (
          <TableState
            icon={WarningCircle}
            isError
            title={t("tasks.loadFailed")}
            action={
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                {t("tasks.retry")}
              </Button>
            }
          />
        ) : undefined
      }
    />
  );
  if (!rows) return table(rows);
  const open = rows.filter(({ group }) => group !== "resolvedRecently");
  const completed = rows.filter(({ group }) => group === "resolvedRecently");
  return (
    <div className="grid gap-2">
      {bulkResult && <TaskBulkApprovalResult {...bulkResult} />}
      {open.length > 0 ? (
        table(open)
      ) : (
        <section className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <TableState icon={Check} title={t("tasks.caughtUp")} />
        </section>
      )}
      {completed.length > 0 && (
        <>
          <Button
            variant="ghost"
            aria-expanded={completedShown}
            onClick={() => setCompletedShown(!completedShown)}
            className="h-auto min-h-11 w-full justify-start md:min-h-8 md:w-fit"
          >
            <CaretRight
              className={cn("transition-transform", completedShown && "rotate-90")}
              aria-hidden
            />
            {t("tasks.group.resolvedRecently")}
            <span className="text-muted-foreground tabular-nums">{completed.length}</span>
          </Button>
          {completedShown && table(completed, false)}
        </>
      )}
    </div>
  );
}

const NO_SORT = { key: "task", direction: "asc" } as const;
