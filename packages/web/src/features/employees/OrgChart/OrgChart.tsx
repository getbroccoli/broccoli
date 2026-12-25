import { Info, WarningCircle, X } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Skeleton,
  TableState,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { DepartmentColour } from "../departmentColour";
import { OrgChartCanvas } from "./OrgChartCanvas";
import { OrgChartToolbar } from "./OrgChartToolbar";
import { CARD_HEIGHT, CARD_WIDTH } from "./orgChartLayout";
import { peopleCountLabel } from "./orgChartSentence";
import {
  branchManagerIds,
  buildOrgTree,
  focusOn,
  initialOpenIds,
  pressChip,
  sameTeamsOpen,
} from "./orgChartTree";
import { useOrgChartPeople } from "./useOrgChartPeople";

type Props = {
  /** Whether the person may set managers, which decides the hint when reporting lines are missing. */
  canManage: boolean;
  /** The table's search, which the chart reads nothing of. */
  tableSearch: string | undefined;
  /** Every department, in the order the query returned them; empty until they load or when they fail. */
  departments: readonly { id: string; name: string }[];
  /** Whether the departments still load, so the filter doesn't name a picked one unavailable yet. */
  departmentsLoading: boolean;
  /** Each department's colour, so the chart's chips and filter match the People list. */
  colourById: ReadonlyMap<string, DepartmentColour>;
  onOpenChange: (open: boolean) => void;
};

/** The chart's chosen view: the focused person and the branches the user opened; null branches mean the opening set. */
type ChosenView = {
  focusId: string | null;
  chosenOpenIds: Set<string> | null;
};

/** People · Org chart: everyone the caller may read, top down and read only, in the People modal. */
export function OrgChart({
  canManage,
  tableSearch,
  departments,
  departmentsLoading,
  colourById,
  onOpenChange,
}: Props) {
  const { people, status, retry } = useOrgChartPeople();
  const tree = useMemo(() => buildOrgTree(people), [people]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const [chosenView, setChosenView] = useState<ChosenView>({
    focusId: null,
    chosenOpenIds: null,
  });
  // The chart's own department filter, separate from the People list's and the focus.
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const focusId =
    chosenView.focusId !== null && tree.people.has(chosenView.focusId) ? chosenView.focusId : null;
  const focusedPerson = focusId === null ? undefined : peopleById.get(focusId);
  // A person the chart no longer has clears the focus, so the opening view shows again.
  const focusGone = chosenView.focusId !== null && focusId === null;
  const openIds = useMemo(
    () => (focusGone ? initialOpenIds(tree) : (chosenView.chosenOpenIds ?? initialOpenIds(tree))),
    [chosenView.chosenOpenIds, focusGone, tree],
  );
  const managerFree = people.filter(
    ({ id, managerId }) => managerId === null || managerId === id,
  ).length;
  const noReportingLines = people.length > 1 && managerFree > 1 && tree.childIds.size === 0;

  const focusPerson = (id: string) => {
    const view = focusOn(id);
    setChosenView({ focusId: view.focusId, chosenOpenIds: view.openIds });
  };
  const showAll = () => setChosenView({ focusId: null, chosenOpenIds: null });
  const expandAll = () => {
    const nextOpenIds = branchManagerIds(tree, focusId);
    // Expanding again would only re-render the same cards.
    if (sameTeamsOpen(tree, openIds, nextOpenIds)) return;
    setChosenView({ focusId, chosenOpenIds: nextOpenIds });
  };
  const collapse = () => {
    const closedIds = new Set<string>();
    if (sameTeamsOpen(tree, openIds, closedIds)) return;
    setChosenView({ focusId, chosenOpenIds: closedIds });
  };
  const pressCardChip = (id: string) => {
    const next = pressChip(tree, { focusId, openIds }, id);
    setChosenView({ focusId: next.focusId, chosenOpenIds: next.openIds });
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="top-auto bottom-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-xl rounded-b-none p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:h-[96vh] sm:max-h-[calc(100dvh-2rem)] sm:w-[90vw] sm:max-w-[90vw] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-b-xl">
        <div
          aria-hidden
          className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden"
        />
        <DialogHeader className="static m-0 flex-row items-baseline gap-2 border-b-0 px-6 pt-5 pb-3">
          <DialogTitle className="text-[17px] font-semibold">
            {t("people.orgChart.title")}
          </DialogTitle>
          <span className="hidden text-[13px] font-normal text-muted-foreground sm:inline">
            {peopleCountLabel(people.length)}
          </span>
        </DialogHeader>
        {tableSearch && status === "ready" && (
          <p className="px-6 pb-3 text-xs text-muted-foreground">
            {t("people.orgChart.tableSearch")}
          </p>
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
                style={{ width: CARD_WIDTH, height: CARD_HEIGHT }}
                className="flex shrink-0 items-start gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5"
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
            <div className="border-b border-border px-6 pb-4">
              <OrgChartToolbar
                focusId={focusId}
                focusName={
                  focusedPerson ? `${focusedPerson.firstName} ${focusedPerson.lastName}` : null
                }
                onFocus={focusPerson}
                onAll={showAll}
                departments={departments}
                departmentsLoading={departmentsLoading}
                colourById={colourById}
                departmentId={departmentId}
                onDepartmentChange={setDepartmentId}
                onCollapse={collapse}
                onExpandAll={expandAll}
              />
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/40">
              {noReportingLines && (
                <p className="mx-8 mt-7 flex max-w-3xl items-start gap-2.5 rounded-lg border border-border bg-background px-4 py-3 text-[13px]">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  {t(canManage ? "people.orgChart.hint.manage" : "people.orgChart.hint.member")}
                </p>
              )}
              <div className="min-h-0 flex-1">
                <OrgChartCanvas
                  tree={tree}
                  peopleById={peopleById}
                  focusId={focusId}
                  openIds={openIds}
                  departmentId={departmentId}
                  colourById={colourById}
                  noReportingLines={noReportingLines}
                  onToggle={pressCardChip}
                  onFocus={focusPerson}
                  onFollow={() => onOpenChange(false)}
                />
              </div>
            </div>
          </>
        )}
        <DialogClose
          render={<Button variant="ghost" size="icon-sm" className="absolute top-4 right-5 z-30" />}
        >
          <X />
          <span className="sr-only">{t("people.orgChart.close")}</span>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
