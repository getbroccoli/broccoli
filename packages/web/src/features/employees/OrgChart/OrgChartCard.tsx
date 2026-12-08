import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { UsersThree } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { Avatar } from "@broccoli/web-sdk/people";
import { Button, cn } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { DepartmentColour } from "../departmentColour";
import { DepartmentChip } from "../DepartmentChip";
import type { OrgChartPerson } from "./useOrgChartPeople";

/** What a card shows, and the three separate things it does: follow the name, toggle the reports or focus the person. */
export type OrgChartCardData = {
  person: OrgChartPerson;
  reportCount: number;
  open: boolean;
  focused: boolean;
  /** Whether the chart's picked department leaves this person outside it. */
  dimmed: boolean;
  /** The department's palette classes, or undefined when the colour map lacks it. */
  departmentColour: DepartmentColour | undefined;
  onToggle: () => void;
  onFocus: () => void;
  onFollow: () => void;
};

/** A card node, keyed by the employee id it shows. */
export type OrgChartCardNode = Node<OrgChartCardData, "orgChartCard">;

type Props = NodeProps<OrgChartCardNode>;

/** One person on the chart: photo or initials, the name as a profile link, job title, location, department and a report chip. */
export function OrgChartCard({ data }: Props) {
  const {
    person,
    reportCount,
    open,
    focused,
    dimmed,
    departmentColour,
    onToggle,
    onFocus,
    onFollow,
  } = data;
  const { id, firstName, lastName, jobTitle, location, department, avatarUrl } = person;
  const name = `${firstName} ${lastName}`;
  return (
    <div
      className={cn(
        "relative flex h-28 w-[260px] items-start gap-2.5 rounded-xl border border-border bg-card p-3 shadow-sm",
        focused && "ring-2 ring-ring",
        dimmed && "opacity-50",
      )}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0" />
      <Avatar
        url={avatarUrl ?? null}
        firstName={firstName}
        lastName={lastName}
        className="size-9"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          aria-label={t("people.orgChart.card.focus", { name })}
          className="nodrag absolute inset-0 cursor-pointer rounded-xl border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onFocus}
        />
        <div className="flex min-w-0 items-center gap-1.5">
          <Link
            to="/people/$employeeId"
            params={{ employeeId: id }}
            search={(previous) => previous}
            onClick={onFollow}
            className="nodrag nopan relative min-w-0 truncate text-[13px] font-medium hover:underline"
          >
            {name}
          </Link>
          {reportCount > 0 && (
            <Button
              variant="outline"
              size="xs"
              className="nodrag nopan relative h-5 shrink-0 gap-1 rounded-full px-1.5 text-[11px]"
              aria-expanded={open}
              aria-label={t(
                reportCount === 1 ? "people.orgChart.reports.one" : "people.orgChart.reports",
                { count: String(reportCount) },
              )}
              onClick={onToggle}
            >
              <UsersThree size={11} aria-hidden />
              {reportCount}
            </Button>
          )}
        </div>
        {jobTitle && <p className="truncate text-[11.5px] text-muted-foreground">{jobTitle}</p>}
        {location && (
          <p className="truncate text-[11.5px] text-muted-foreground">{location.name}</p>
        )}
        {department && <DepartmentChip department={department} colour={departmentColour} />}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="opacity-0"
      />
    </div>
  );
}
