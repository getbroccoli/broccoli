import {
  Controls,
  useOptionsStore,
  useReactFlow,
  useReactFlowStoreApi,
  type FitBounds,
  type FitBoundsOptions,
} from "@xyflow/react";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { DragHint } from "./DragHint";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  gridViewport,
  layoutBounds,
  type OrgChartPosition,
} from "./orgChartLayout";

/** Fit shows a team of 16 direct reports at 390 px, where React Flow's 0.5 default minimum is too high. */
export const MIN_ZOOM = 0.05;

/** The fit control keeps the 5% margin React Flow's own fit leaves around the whole layout. */
const FIT_CONTROL_OPTIONS: FitBoundsOptions = { padding: "5%" };

/** Keeps React Flow's own fit off the mounted cards, so only onFitView's whole-layout fit runs. */
const SKIP_PARTIAL_FIT = { nodes: [] };

/** A focus centres its card at 100%, so the person stays readable on a 390 px screen. */
const FOCUS_ZOOM = 1;

/** The room the opening tree keeps either side, so its outer cards sit inside the chart's edge. */
const OPENING_SIDE_ROOM = 24;

/** The room above the opening tree's root, so the empty canvas falls below it as the design's board 2 shows. */
const OPENING_TOP_ROOM = 48;

type Props = {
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
export function ChartViewport({ focusId, reportCount, positions, noReportingLines }: Props) {
  const { setCenter, fitBounds, setViewport } = useReactFlow();
  const { viewportStore } = useReactFlowStoreApi();
  const paneWidth = useSyncExternalStore(
    viewportStore.subscribe,
    () => viewportStore.getState().width,
  );
  const paneHeight = useSyncExternalStore(
    viewportStore.subscribe,
    () => viewportStore.getState().height,
  );
  const maxZoom = useOptionsStore((state) => state.maxZoom);
  const hadFocus = useRef(false);
  const placedOpening = useRef(false);
  // The pane's size is a dependency so a resize re-centres the focused card instead of leaving it
  // where the old pane put it, off-screen once the window narrows.
  useEffect(() => {
    if (focusId === null) return;
    hadFocus.current = true;
    const position = positions.get(focusId);
    if (!position) return;
    if (paneWidth === 0 || paneHeight === 0) return;
    void setCenter(position.x + CARD_WIDTH / 2, position.y + CARD_HEIGHT / 2, {
      zoom: FOCUS_ZOOM,
    });
  }, [focusId, positions, paneWidth, paneHeight, setCenter]);
  useEffect(() => {
    if (focusId !== null) return;
    // The opening is placed once, as soon as the pane is measured; All returns to it.
    const returnToOpening = hadFocus.current;
    if (!returnToOpening && placedOpening.current) return;
    if (paneWidth === 0 || paneHeight === 0) return;
    hadFocus.current = false;
    placedOpening.current = true;
    if (positions.size === 0) return;
    if (noReportingLines) {
      void setViewport(gridViewport(layoutBounds(positions).width, paneWidth));
      return;
    }
    void setViewport(openingViewport(positions, paneWidth, paneHeight, maxZoom));
  }, [focusId, positions, noReportingLines, paneWidth, paneHeight, maxZoom, setViewport]);
  return (
    <>
      <Controls
        position="bottom-left"
        showInteractive={false}
        fitViewOptions={SKIP_PARTIAL_FIT}
        onFitView={() => fitToLayout(fitBounds, positions)}
      />
      <DragHint reportCount={reportCount} paneWidth={paneWidth} />
    </>
  );
}

/** Fits the viewport to the whole layout, since a batch shows only part of the cards. */
function fitToLayout(fitBounds: FitBounds, positions: ReadonlyMap<string, OrgChartPosition>): void {
  if (positions.size === 0) return;
  void fitBounds(layoutBounds(positions), FIT_CONTROL_OPTIONS);
}

/** Fits the opening tree with room either side and its root near the top, rather than centred. */
function openingViewport(
  positions: ReadonlyMap<string, OrgChartPosition>,
  paneWidth: number,
  paneHeight: number,
  maxZoom: number,
): { x: number; y: number; zoom: number } {
  const bounds = layoutBounds(positions);
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(
      (paneWidth - OPENING_SIDE_ROOM * 2) / bounds.width,
      (paneHeight - OPENING_TOP_ROOM * 2) / bounds.height,
      maxZoom,
    ),
  );
  return {
    x: (paneWidth - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: OPENING_TOP_ROOM - bounds.y * zoom,
    zoom,
  };
}
