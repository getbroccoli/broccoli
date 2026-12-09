import { ReactFlow, type Edge, type NodeTypes } from "@xyflow/react";
import { useEffect, useMemo, useRef, type FocusEvent } from "react";

import { t } from "@/i18n";

import type { DepartmentColour } from "../departmentColour";
import { ChartViewport, MIN_ZOOM } from "./ChartViewport";
import { OrgChartCard, type OrgChartCardNode } from "./OrgChartCard";
import { layoutOrgChart, type OrgChartPosition } from "./orgChartLayout";
import { cardSentence } from "./orgChartSentence";
import { dimmedIds, nearestShownId, shownIds as chartShownIds, type OrgTree } from "./orgChartTree";
import type { OrgChartPerson } from "./useOrgChartPeople";
import { useBatchedIds } from "./useBatchedIds";
import "@xyflow/react/dist/style.css";

type Props = {
  tree: OrgTree;
  peopleById: ReadonlyMap<string, OrgChartPerson>;
  /** The focused person's id, or null when the whole chart is shown. */
  focusId: string | null;
  openIds: ReadonlySet<string>;
  /** The department the chart dims everyone outside of; undefined for all of them. */
  departmentId: string | undefined;
  /** Each department's colour, so each card's chip matches the People list. */
  colourById: ReadonlyMap<string, DepartmentColour>;
  /** Whether the chart has no reporting lines: its cards show name and job title only, and it opens on the centred grid. */
  noReportingLines: boolean;
  onToggle: (id: string) => void;
  onFocus: (id: string) => void;
  onFollow: (id: string) => void;
};

const NODE_TYPES = { orgChartCard: OrgChartCard } satisfies NodeTypes;

/** The chart's canvas: the visible branches, laid out once per shown set, with pan and zoom only. */
export function OrgChartCanvas({
  tree,
  peopleById,
  focusId,
  openIds,
  departmentId,
  colourById,
  noReportingLines,
  onToggle,
  onFocus,
  onFollow,
}: Props) {
  const shownIds = useMemo(() => chartShownIds(tree, focusId, openIds), [tree, focusId, openIds]);
  const positions = useMemo(
    () => layoutOrgChart(shownIds, tree.childIds).positions,
    [shownIds, tree.childIds],
  );
  // Dimming is separate from the shown set, so picking a department relays nothing out.
  const dimmed = useMemo(
    () => dimmedIds([...peopleById.values()], departmentId),
    [peopleById, departmentId],
  );
  const graph = useMemo(
    () =>
      buildGraph(
        tree,
        peopleById,
        shownIds,
        positions,
        focusId,
        openIds,
        dimmed,
        noReportingLines,
        colourById,
        onToggle,
        onFocus,
        onFollow,
      ),
    [
      tree,
      peopleById,
      shownIds,
      positions,
      focusId,
      openIds,
      dimmed,
      noReportingLines,
      colourById,
      onToggle,
      onFocus,
      onFollow,
    ],
  );
  // The graph above keeps every shown card, so its node objects stay identical between batches.
  const mountedIds = useBatchedIds(shownIds);
  const mountedGraph = useMemo(() => mountedCards(graph, mountedIds), [graph, mountedIds]);
  const lastFocusedCardId = useRef<string | null>(null);
  const rememberFocusedCard = (event: FocusEvent<HTMLDivElement>): void => {
    if (!(event.target instanceof Element)) return;
    const cardId = event.target.closest(".react-flow__node")?.getAttribute("data-id") ?? null;
    if (cardId !== null) lastFocusedCardId.current = cardId;
  };
  useEffect(() => {
    const removedId = lastFocusedCardId.current;
    if (removedId === null || shownIds.includes(removedId)) return;
    // Decide here: the card unmounts and Base UI parks focus either side of the first frame.
    const active = document.activeElement;
    const holdsRemovedCard =
      active?.closest(".react-flow__node")?.getAttribute("data-id") === removedId;
    // Focus is lost when it fell to the page or a dialog parked it on the pane's ancestor popup.
    const lostFocus = active === null || active.contains(document.querySelector(".react-flow"));
    if (!holdsRemovedCard && !lostFocus) return;
    const nearestId = nearestShownId(tree, removedId, shownIds);
    if (nearestId === null) return;
    const focusNearest = (): boolean => {
      const card = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nearestId)}"]`);
      const button = card?.querySelector("button");
      button?.focus();
      return button != null;
    };
    // Moving focus before React Flow unmounts the removed card leaves Base UI nothing to park.
    if (holdsRemovedCard && focusNearest()) return;
    // Base UI parks lost focus in its own frame, queued after ours, so focus a frame later still.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(focusNearest);
    });
    return () => cancelAnimationFrame(frame);
  }, [tree, shownIds]);
  const ariaLabels = useMemo(
    () => ({
      "controls.ariaLabel": t("people.orgChart.controls"),
      "controls.zoomIn.ariaLabel": t("people.orgChart.zoomIn"),
      "controls.zoomOut.ariaLabel": t("people.orgChart.zoomOut"),
      "controls.fitView.ariaLabel": t("people.orgChart.fit"),
    }),
    [],
  );
  // The hint counts the focused person's reports the chart shows now, not a collapsed branch's.
  const focusedReportCount =
    focusId === null
      ? 0
      : (tree.childIds.get(focusId) ?? []).filter((id) => shownIds.includes(id)).length;
  return (
    <ReactFlow
      nodes={mountedGraph.nodes}
      edges={mountedGraph.edges}
      nodeTypes={NODE_TYPES}
      minZoom={MIN_ZOOM}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      disableKeyboardA11y
      deleteKeyCode={null}
      ariaLabelConfig={ariaLabels}
      proOptions={{ hideAttribution: true }}
      onFocus={rememberFocusedCard}
    >
      <ChartViewport
        focusId={focusId}
        reportCount={focusedReportCount}
        positions={positions}
        noReportingLines={noReportingLines}
      />
    </ReactFlow>
  );
}

/** The graph trimmed to the cards mounted now: their nodes, and the edges with both ends mounted. */
function mountedCards(
  graph: { nodes: OrgChartCardNode[]; edges: Edge[] },
  mountedIds: ReadonlySet<string>,
): { nodes: OrgChartCardNode[]; edges: Edge[] } {
  return {
    nodes: graph.nodes.filter((node) => mountedIds.has(node.id)),
    edges: graph.edges.filter((edge) => mountedIds.has(edge.source) && mountedIds.has(edge.target)),
  };
}

/** The shown cards and the reporting lines between them, laid out top down from the current set. */
function buildGraph(
  tree: OrgTree,
  peopleById: ReadonlyMap<string, OrgChartPerson>,
  shownIds: readonly string[],
  positions: ReadonlyMap<string, OrgChartPosition>,
  focusId: string | null,
  openIds: ReadonlySet<string>,
  dimmed: ReadonlySet<string>,
  noReportingLines: boolean,
  colourById: ReadonlyMap<string, DepartmentColour>,
  onToggle: (id: string) => void,
  onFocus: (id: string) => void,
  onFollow: (id: string) => void,
): { nodes: OrgChartCardNode[]; edges: Edge[] } {
  const nodes = shownIds.flatMap((id): OrgChartCardNode[] => {
    const person = peopleById.get(id);
    if (!person) return [];
    const reportCount = tree.childIds.get(id)?.length ?? 0;
    return [
      {
        id,
        type: "orgChartCard",
        position: positions.get(id) ?? { x: 0, y: 0 },
        // React Flow drops pointer events on a locked node, which would swallow the card's controls.
        style: { pointerEvents: "all" },
        data: {
          person,
          sentence: cardSentence(person, managerName(tree, peopleById, id), reportCount),
          reportCount,
          open: openIds.has(id),
          focused: id === focusId,
          dimmed: dimmed.has(id),
          compact: noReportingLines,
          departmentColour: person.department ? colourById.get(person.department.id) : undefined,
          onToggle: () => onToggle(id),
          onFocus: () => onFocus(id),
          onFollow: () => onFollow(id),
        },
      },
    ];
  });
  return { nodes, edges: shownEdges(tree, shownIds) };
}

/** The reporting lines between the shown people, in the chart's child order. */
function shownEdges(tree: OrgTree, shownIds: readonly string[]): Edge[] {
  const shown = new Set(shownIds);
  return shownIds.flatMap((id): Edge[] =>
    (tree.childIds.get(id) ?? [])
      .filter((reportId) => shown.has(reportId))
      .map((reportId) => ({
        id: `${id}:${reportId}`,
        source: id,
        target: reportId,
        type: "smoothstep",
        style: { stroke: "var(--color-border)" },
      })),
  );
}

/** The name of the person's manager, or null when they have no manager in the list. */
function managerName(
  tree: OrgTree,
  peopleById: ReadonlyMap<string, OrgChartPerson>,
  personId: string,
): string | null {
  const managerId = tree.managerIds.get(personId) ?? null;
  const manager = managerId === null ? null : peopleById.get(managerId);
  return manager ? `${manager.firstName} ${manager.lastName}` : null;
}
