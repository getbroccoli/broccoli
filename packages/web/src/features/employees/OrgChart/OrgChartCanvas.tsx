import {
  Controls,
  ReactFlow,
  useReactFlow,
  useReactFlowStoreApi,
  type Edge,
  type FitBounds,
  type FitBoundsOptions,
  type NodeTypes,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useSyncExternalStore, type FocusEvent } from "react";

import { t } from "@/i18n";

import type { DepartmentColour } from "../departmentColour";
import { DragHint } from "./DragHint";
import { OrgChartCard, type OrgChartCardNode } from "./OrgChartCard";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  gridViewport,
  layoutBounds,
  layoutOrgChart,
  type OrgChartPosition,
} from "./orgChartLayout";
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

/** Fit shows a team of 16 direct reports at 390 px, where React Flow's 0.5 default minimum is too high. */
const MIN_ZOOM = 0.05;

/** The opening fit and the return to All: room around the whole layout, at the same minimum zoom. */
const FIT_VIEW_OPTIONS = { padding: 0.2, minZoom: MIN_ZOOM };

/** The fit control keeps the 5% margin React Flow's own fit leaves around the whole layout. */
const FIT_CONTROL_OPTIONS: FitBoundsOptions = { padding: "5%" };

/** Keeps React Flow's own fit off the mounted cards, so only onFitView's whole-layout fit runs. */
const SKIP_PARTIAL_FIT = { nodes: [] };

/** A focus centres its card at 100%, so the person stays readable on a 390 px screen. */
const FOCUS_ZOOM = 1;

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
      onInit={(instance) => {
        if (!noReportingLines) fitToLayout(instance.fitBounds, positions);
      }}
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

type ViewportProps = {
  focusId: string | null;
  /** How many direct reports the focused person has, for the drag hint. */
  reportCount: number;
  positions: ReadonlyMap<string, OrgChartPosition>;
  /** Whether the chart has no reporting lines, so it opens on the centred grid rather than a fit. */
  noReportingLines: boolean;
};

/**
 * The controls, the phone's drag hint, and the viewport kept in step with the focus: the focused
 * card centred, and the opening view back on All. Without a focus, an Expand all, Collapse or chip
 * press leaves the viewport alone.
 */
function ChartViewport({ focusId, reportCount, positions, noReportingLines }: ViewportProps) {
  const { setCenter, fitBounds, setViewport } = useReactFlow();
  const { viewportStore } = useReactFlowStoreApi();
  const paneWidth = useSyncExternalStore(
    viewportStore.subscribe,
    () => viewportStore.getState().width,
  );
  const hadFocus = useRef(false);
  const placedOpening = useRef(false);
  useEffect(() => {
    if (focusId !== null) {
      hadFocus.current = true;
      const position = positions.get(focusId);
      if (position) {
        void setCenter(position.x + CARD_WIDTH / 2, position.y + CARD_HEIGHT / 2, {
          zoom: FOCUS_ZOOM,
        });
      }
      return;
    }
    // A grid has no fit: it opens once, as soon as the pane is measured, and All returns to it.
    if (!hadFocus.current && (placedOpening.current || !noReportingLines)) return;
    if (paneWidth === 0) return;
    hadFocus.current = false;
    placedOpening.current = true;
    if (noReportingLines) {
      void setViewport(gridViewport(layoutBounds(positions).width, paneWidth));
      return;
    }
    fitToLayout(fitBounds, positions);
  }, [focusId, positions, noReportingLines, paneWidth, setCenter, fitBounds, setViewport]);
  return (
    <>
      <Controls
        position="bottom-left"
        showInteractive={false}
        fitViewOptions={SKIP_PARTIAL_FIT}
        onFitView={() => fitToLayout(fitBounds, positions, FIT_CONTROL_OPTIONS)}
      />
      <DragHint reportCount={reportCount} paneWidth={paneWidth} />
    </>
  );
}

/** Fits the viewport to the whole layout, since a batch shows only part of the cards. */
function fitToLayout(
  fitBounds: FitBounds,
  positions: ReadonlyMap<string, OrgChartPosition>,
  options: FitBoundsOptions = FIT_VIEW_OPTIONS,
): void {
  if (positions.size === 0) return;
  void fitBounds(layoutBounds(positions), options);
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
