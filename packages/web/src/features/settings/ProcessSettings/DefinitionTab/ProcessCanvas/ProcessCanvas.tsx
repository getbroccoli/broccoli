import {
  Controls,
  type NodeTypes,
  ReactFlow,
  useReactFlow,
  useReactFlowStoreApi,
} from "@xyflow/react";
import { useEffect, useEffectEvent } from "react";

import { t } from "@/i18n";

import type { DraftView, Place } from "../../definition";
import { ProcessCard } from "./ProcessCard";
import { processGraph } from "./processGraph";
import { CARD_HEIGHT } from "./processLayout";
import "@xyflow/react/dist/style.css";

type Props = {
  view: DraftView;
  place: Place;
  /** The parts with something to fix. */
  problemPlaces: readonly Place[];
  onSelect: (place: Place) => void;
  /** Adds a step after another, or after the start for null; left out when nothing may change. */
  onAddAfter?: (stepKey: string | null) => void;
};

/** The process as cards and lines, top to bottom. */
export function ProcessCanvas(props: Props) {
  const { nodes, edges } = processGraph(props);
  const lowest = Math.max(...nodes.map(({ position }) => position.y));
  return (
    <div
      role="group"
      aria-label={t("processBuilder.canvas")}
      style={{ height: lowest + CARD_HEIGHT + 2 * EDGE_GAP }}
      className="max-h-[60dvh] min-h-[360px] overflow-hidden rounded-xl border border-border bg-muted/30 lg:max-h-[75dvh]"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        minZoom={0.2}
        maxZoom={1.25}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        disableKeyboardA11y
        deleteKeyCode={null}
        preventScrolling={false}
        zoomOnScroll={false}
        ariaLabelConfig={ARIA_LABELS}
        proOptions={PRO_OPTIONS}
      >
        <Controls showInteractive={false} fitViewOptions={FIT} />
        <FitWhenCardsMove
          layout={nodes.map(({ position }) => `${position.x},${position.y}`).join(" ")}
          selectedY={nodes.find(({ data }) => data.isSelected)?.position.y ?? 0}
        />
      </ReactFlow>
    </div>
  );
}

const NODE_TYPES = { processCard: ProcessCard } satisfies NodeTypes;
const PRO_OPTIONS = { hideAttribution: true };
const FIT = { padding: "24px", maxZoom: 1 } as const;
/** Small enough to see most of a process, large enough to read its cards. */
const READABLE_ZOOM = 0.85;
const EDGE_GAP = 24;
const ARIA_LABELS = {
  "controls.ariaLabel": t("processBuilder.canvas.controls"),
  "controls.zoomIn.ariaLabel": t("processBuilder.canvas.zoomIn"),
  "controls.zoomOut.ariaLabel": t("processBuilder.canvas.zoomOut"),
  "controls.fitView.ariaLabel": t("processBuilder.canvas.fit"),
};

type FitProps = { layout: string; /** How far down the selected card is. */ selectedY: number };

/** Shows the cards again once one comes, goes or moves: from the top, or down to the selected one. */
function FitWhenCardsMove({ layout, selectedY }: FitProps) {
  const { fitView, getViewport, setViewport } = useReactFlow();
  const { viewportStore } = useReactFlowStoreApi();
  const showCards = useEffectEvent(async () => {
    await fitView({ ...FIT, minZoom: READABLE_ZOOM });
    const { x, zoom } = getViewport();
    const lowestY = viewportStore.getState().height - EDGE_GAP - (selectedY + CARD_HEIGHT) * zoom;
    await setViewport({ x, zoom, y: Math.min(EDGE_GAP, lowestY) });
  });
  useEffect(() => void showCards(), [layout]);
  return null;
}
