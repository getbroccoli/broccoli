import { Controls, type NodeTypes, ReactFlow, useReactFlow } from "@xyflow/react";
import { useEffect } from "react";

import { t } from "@/i18n";

import type { DraftView, Place } from "../../definition";
import { ProcessCard } from "./ProcessCard";
import { processGraph } from "./processGraph";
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
  return (
    <div
      role="group"
      aria-label={t("processBuilder.canvas")}
      className="h-[420px] overflow-hidden rounded-xl border border-border bg-muted/30 lg:h-[560px]"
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
        />
      </ReactFlow>
    </div>
  );
}

const NODE_TYPES = { processCard: ProcessCard } satisfies NodeTypes;
const PRO_OPTIONS = { hideAttribution: true };
const FIT = { padding: 0.12, maxZoom: 1 };
const TOP_GAP = 24;
const ARIA_LABELS = {
  "controls.ariaLabel": t("processBuilder.canvas.controls"),
  "controls.zoomIn.ariaLabel": t("processBuilder.canvas.zoomIn"),
  "controls.zoomOut.ariaLabel": t("processBuilder.canvas.zoomOut"),
  "controls.fitView.ariaLabel": t("processBuilder.canvas.fit"),
};

/** Shows every card again once one comes, goes or moves, from the top of the canvas. */
function FitWhenCardsMove({ layout }: { layout: string }) {
  const { fitView, getViewport, setViewport } = useReactFlow();
  useEffect(() => {
    void fitView(FIT).then(() => setViewport({ ...getViewport(), y: TOP_GAP }));
  }, [layout, fitView, getViewport, setViewport]);
  return null;
}
