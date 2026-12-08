import { WarningCircle } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Skeleton,
  TableState,
} from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import { OrgChartCanvas } from "./OrgChartCanvas";
import { buildOrgTree, initialOpenIds, toggleOpen } from "./orgChartTree";
import { useOrgChartPeople } from "./useOrgChartPeople";

type Props = {
  /** Whether the person may set managers, which decides the hint when reporting lines are missing. */
  canManage: boolean;
  /** The table's search, which the chart reads nothing of. */
  tableSearch: string | undefined;
  onOpenChange: (open: boolean) => void;
};

/** People · Org chart: everyone the caller may read, top down and read only, in the People modal. */
export function OrgChart({ canManage, tableSearch, onOpenChange }: Props) {
  const { people, status, retry } = useOrgChartPeople();
  const tree = useMemo(() => buildOrgTree(people), [people]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  // Nobody has chosen a branch yet, so the opening set stays the roots and their direct reports.
  const [chosenOpenIds, setChosenOpenIds] = useState<ReadonlySet<string> | null>(null);
  const openIds = chosenOpenIds ?? initialOpenIds(tree);
  const managerFree = people.filter(
    ({ id, managerId }) => managerId === null || managerId === id,
  ).length;
  const noReportingLines = people.length > 1 && managerFree > 1 && tree.childIds.size === 0;
  const toggle = (id: string) => setChosenOpenIds(toggleOpen(openIds, id));

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[96vh] max-h-[calc(100dvh-2rem)] w-[90vw] flex-col overflow-hidden sm:max-w-[90vw]"
        closeLabel={t("people.orgChart.close")}
      >
        <DialogHeader>
          <DialogTitle>{t("people.orgChart.title")}</DialogTitle>
        </DialogHeader>
        {tableSearch && status === "ready" && (
          <p className="text-xs text-muted-foreground">{t("people.orgChart.tableSearch")}</p>
        )}
        {status === "loading" && (
          <div
            role="status"
            className="flex min-h-0 flex-1 flex-wrap content-center items-center justify-center gap-4 overflow-hidden"
          >
            <span className="sr-only">{t("people.orgChart.loading")}</span>
            {[0, 1, 2].map((card) => (
              <div
                key={card}
                aria-hidden
                className="flex h-24 w-[260px] shrink-0 items-start gap-2.5 rounded-xl border border-border bg-card p-3"
              >
                <Skeleton className="size-9 rounded-full" />
                <div className="flex flex-1 flex-col gap-2 pt-0.5">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
            ))}
          </div>
        )}
        {status === "failed" && (
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <TableState
              isError
              icon={WarningCircle}
              title={t("people.orgChart.error.title")}
              detail={t("people.error.detail")}
              action={
                <Button variant="outline" size="sm" onClick={retry}>
                  {t("people.error.retry")}
                </Button>
              }
            />
          </div>
        )}
        {status === "ready" && (
          <>
            {noReportingLines && (
              <p className="text-sm text-muted-foreground">
                {t(canManage ? "people.orgChart.hint.manage" : "people.orgChart.hint.member")}
              </p>
            )}
            <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border">
              <OrgChartCanvas
                tree={tree}
                peopleById={peopleById}
                openIds={openIds}
                onToggle={toggle}
                onFollow={() => onOpenChange(false)}
              />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
