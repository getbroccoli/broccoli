import {
  Handle,
  Position,
  useReactFlow,
  useReactFlowStoreApi,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import type { FocusEvent } from "react";
import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { cn } from "@getbroccoli/web-sdk/ui";

import type { DepartmentColour } from "../departmentColour";
import { DepartmentChip } from "../DepartmentChip";
import { listSearchOf } from "../EmployeePanel";
import { CARD_HEIGHT, CARD_WIDTH } from "./orgChartLayout";
import { reportLabel } from "./orgChartSentence";
import type { OrgChartPerson } from "./useOrgChartPeople";

/** What a card shows, and the three separate things it does: follow the name, toggle the reports or focus the person. */
export type OrgChartCardData = {
  person: OrgChartPerson;
  /** The whole card as one spoken sentence, the focus button's label. */
  sentence: string;
  reportCount: number;
  open: boolean;
  focused: boolean;
  /** Whether the chart's picked department leaves this person outside it. */
  dimmed: boolean;
  /** Whether the card drops its department and location line, for a chart with no reporting lines. */
  compact: boolean;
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
export function OrgChartCard({ data, positionAbsoluteX, positionAbsoluteY }: Props) {
  const {
    person,
    sentence,
    reportCount,
    open,
    focused,
    dimmed,
    compact,
    departmentColour,
    onToggle,
    onFocus,
    onFollow,
  } = data;
  const { id, firstName, lastName, jobTitle, location, department, avatarUrl } = person;
  const name = `${firstName} ${lastName}`;
  const { setCenter } = useReactFlow();
  const { viewportStore } = useReactFlowStoreApi();

  const keepCardInView = (event: FocusEvent<HTMLDivElement>): void => {
    const element = event.target;
    if (!(element instanceof Element) || !element.matches(":focus-visible")) return;
    const { transform, width, height } = viewportStore.getState();
    const [x, y, zoom] = transform;
    const left = x + positionAbsoluteX * zoom;
    const top = y + positionAbsoluteY * zoom;
    const inside =
      left >= 0 &&
      top >= 0 &&
      left + CARD_WIDTH * zoom <= width &&
      top + CARD_HEIGHT * zoom <= height;
    if (inside) return;
    void setCenter(positionAbsoluteX + CARD_WIDTH / 2, positionAbsoluteY + CARD_HEIGHT / 2, {
      zoom,
    });
  };

  return (
    <div
      onFocus={keepCardInView}
      style={{ width: CARD_WIDTH, height: CARD_HEIGHT }}
      className={cn(
        "relative flex items-start gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm",
        focused && "outline-2 -outline-offset-2 outline-foreground",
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
          aria-label={sentence}
          className="nodrag absolute inset-0 cursor-pointer rounded-xl border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onFocus}
        />
        <Link
          to="/people/$employeeId"
          params={{ employeeId: id }}
          search={listSearchOf}
          onClick={onFollow}
          className="nodrag nopan relative min-w-0 truncate text-[13px] leading-[18px] font-semibold hover:underline"
        >
          {name}
        </Link>
        {jobTitle && (
          <p
            className={cn(
              "text-[11.5px] leading-4 text-muted-foreground",
              compact ? "line-clamp-2" : "truncate",
            )}
          >
            {jobTitle}
          </p>
        )}
        {!compact && (department || location) && (
          <div className="flex min-w-0 items-center gap-1.5">
            {department && (
              <DepartmentChip
                department={department}
                colour={departmentColour}
                className="py-0 leading-4"
              />
            )}
            {location && (
              <span className="truncate text-[11.5px] leading-4 text-muted-foreground">
                {department && <span aria-hidden>· </span>}
                {location.name}
              </span>
            )}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="opacity-0"
      />
      {reportCount > 0 && (
        <button
          type="button"
          className="nodrag nopan absolute bottom-0 left-1/2 flex h-5 -translate-x-1/2 translate-y-1/2 items-center gap-1 rounded-full border border-border bg-background px-2 text-[11px] font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-expanded={open}
          aria-label={reportLabel(reportCount)}
          onClick={onToggle}
        >
          {reportCount}
          {open ? <CaretUp size={10} aria-hidden /> : <CaretDown size={10} aria-hidden />}
        </button>
      )}
    </div>
  );
}
